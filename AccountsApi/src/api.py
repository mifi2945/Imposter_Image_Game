from fastapi import FastAPI, HTTPException, Request, Response, Depends, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from google.cloud import firestore
import google.cloud.exceptions
import os
import datetime
import re
import uuid

from .type import *
from .auth import verify_authenticated_token
from .pw_access import hash_password, verify_password
from .token_access import Token
from . import request_logging

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.environ.get("CORS_ORIGINS", "").split(",")
        if origin.strip()
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

_VALID_TRACE_ID = re.compile(r"[A-Za-z0-9._-]{1,128}\Z")


@app.middleware("http")
async def log_requests(request: Request, call_next):
    supplied_trace_id = request.headers.get("X-Trace-ID", "")
    trace_id = (
        supplied_trace_id
        if _VALID_TRACE_ID.fullmatch(supplied_trace_id)
        else uuid.uuid4().hex
    )
    request.state.trace_id = trace_id

    try:
        response = await call_next(request)
    except Exception:
        request_logging.log(
            f"request_failed method={request.method} path={request.url.path}",
            trace_id,
            request_logging.LogLevel.ERROR,
        )
        raise

    level = (
        request_logging.LogLevel.ERROR
        if response.status_code >= 500
        else request_logging.LogLevel.WARN
        if response.status_code >= 400
        else request_logging.LogLevel.INFO
    )
    request_logging.log(
        f"request method={request.method} path={request.url.path} status={response.status_code}",
        trace_id,
        level,
    )
    response.headers["X-Trace-ID"] = trace_id
    return response


bearer_scheme = HTTPBearer()
db = firestore.AsyncClient(project=os.environ.get("PROJECT", "impostor-image-game-514519"), 
                           database=os.environ.get("ACCOUNTS_DB", "accounts-api-db"))

LOCALHOST_IPS = {"127.0.0.1", "::1"}
DB_COLLECTION = "users"
SERVICE_COLLECTION = "service_accounts"
ROUND_AWARDS_COLLECTION = "round_awards"

def verify_localhost(request: Request):
    client_host = request.client.host if request.client else None
    local_emulator = (
        os.environ.get("PROJECT") == "local-dev"
        and bool(os.environ.get("FIRESTORE_EMULATOR_HOST"))
    )
    if client_host not in LOCALHOST_IPS and not local_emulator:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin signup is only available to localhost or the local emulator stack"
        )

def verify_service_account(credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
    claims = Token.verify_access_token(credentials.credentials)
    if claims is None or claims.get("role") != Role.SERVICE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Service account endpoint"
        )

@app.post("/sign_up", status_code=status.HTTP_201_CREATED)
async def sign_up(account: Account):
    user = account.username
    doc = await db.collection(DB_COLLECTION).document(user).get()
    if doc.exists:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username already exists"
        )

    pw = account.password
    tokens = Token.gen_tokens(user, Role.USER)

    # save to db
    doc = AccountDB(
        role=Role.USER,
        password=hash_password(pw),
        refresh_token=tokens['hash_refresh_token'],
        expires=(datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7)).isoformat()
    ).model_dump()
    try:
        await db.collection(DB_COLLECTION).document(user).create(doc)
    except google.cloud.exceptions.Conflict as e:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username already exists"
        )

    return {"access_token": tokens["access_token"],
            "refresh_token": tokens["raw_refresh_token"]}

@app.post("/sign_in", status_code=status.HTTP_200_OK)
async def sign_in(account: Account):
    user = account.username
    pw = account.password
    doc = await db.collection(DB_COLLECTION).document(user).get()

    # user does not exist / wrong password
    if not doc.exists or not verify_password(pw, doc.get("password")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Wrong username or password"
        )

    tokens = Token.gen_tokens(user, doc.get("role"))
    refresh_token_update = {
        "refresh_token": tokens['hash_refresh_token'],
        "expires": (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7)).isoformat()
    }
    await db.collection(DB_COLLECTION).document(user).update(refresh_token_update)
    return {
        "access_token": tokens["access_token"],
        "refresh_token": tokens["raw_refresh_token"]
    }
    

@app.get("/public_key")
async def get_public_key():
    return Token.get_public_key()


@app.get("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
    claims = Token.verify_access_token(credentials.credentials)
    if claims is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Access token invalid or expired"
        )
    
    jwt = JWT(**claims)
    doc = await db.collection(DB_COLLECTION).document(jwt.sub).get()
    if not doc.exists:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subject does not exist"
        )

    # set refresh token and exp date to none and now, respectively
    update = {"refresh_token": "",
              "expires": datetime.datetime.now(datetime.timezone.utc).isoformat()}
    await db.collection(DB_COLLECTION).document(jwt.sub).update(update)

    return
    

@app.post("/refresh", status_code=status.HTTP_200_OK)
async def refresh(body: RefreshBody):
    username = body.username
    refresh_token = body.refresh_token

    doc = await db.collection(DB_COLLECTION).document(username).get()
    if not doc.exists:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subject does not exist"
        )
    
    expires: datetime.datetime = doc.get("expires")
    token = doc.get("refresh_token")
    if len(token) <= 0 or token != Token.hash_token(refresh_token) or datetime.datetime.fromisoformat(expires) <= datetime.datetime.now(datetime.timezone.utc):
        # the refresh token is wrong or expired
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or expired refresh token"
        )

    return {"access_token": Token.create_access_token(username, doc.get("role"))}


@app.get("/users")
async def get_users(credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
    claims = Token.verify_access_token(credentials.credentials)
    if claims is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Access token invalid or expired"
        )

    jwt = JWT(**claims)
    print(jwt.role)
    if jwt.role != Role.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admins only"
        )

    users = db.collection(DB_COLLECTION).select([]).stream()
    return [user.id async for user in users]


@app.post("/sign_up_admin", dependencies=[Depends(verify_localhost)], status_code=status.HTTP_201_CREATED)
async def sign_up_admin(account: Account):
    user = account.username
    doc = await db.collection(DB_COLLECTION).document(user).get()
    if doc.exists:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username already exists"
        )

    pw = account.password
    tokens = Token.gen_tokens(user, Role.ADMIN)

    # save to db
    doc = AccountDB(
        role=Role.ADMIN,
        password=hash_password(pw),
        refresh_token=tokens['hash_refresh_token'],
        expires=(datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=7)).isoformat()
    ).model_dump()

    try:
        await db.collection(DB_COLLECTION).document(user).create(doc)
    except google.cloud.exceptions.Conflict as e:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username already exists"
        )
    
    return {"access_token": tokens["access_token"],
            "refresh_token": tokens["raw_refresh_token"]}

@app.get("/stats", dependencies=[Depends(verify_authenticated_token)])
async def get_stats(n: int | None = None):
    users = db.collection(DB_COLLECTION).select(["points"]).order_by("points", firestore.Query.DESCENDING)
    if n is not None:
        if n <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="n has to be greater than 0"
            )
        users = users.limit(n)

    return [AccountStat(username=user.id, points=user.get("points")) async for user in users.stream()]

@app.patch("/stats", dependencies=[Depends(verify_service_account)], status_code=status.HTTP_200_OK)
async def set_stats(account: AccountStat):
    user = account.username

    doc = db.collection(DB_COLLECTION).document(user)

    # user does not exist
    if not (await doc.get([])).exists:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User does not exist"
        )

    await doc.update({"points": account.points})
    new_points = (await doc.get(["points"])).get("points")
    return {"points": new_points}


@app.post("/stats/award-round", dependencies=[Depends(verify_service_account)])
async def award_round(award: RoundAward):
    """Apply one round's score increments atomically, even if the caller retries."""
    marker = db.collection(ROUND_AWARDS_COLLECTION).document(f"{award.lobby_id}:{award.round}")
    batch = db.batch()
    batch.create(marker, {"points": award.points})
    for username, points in award.points.items():
        batch.update(db.collection(DB_COLLECTION).document(username), {"points": firestore.Increment(points)})
    try:
        await batch.commit()
    except google.cloud.exceptions.Conflict:
        previous = await marker.get()
        if previous.exists and previous.get("points") == award.points:
            return {"awarded": False}
        raise HTTPException(status.HTTP_409_CONFLICT, "Round already awarded with different points")
    except google.cloud.exceptions.NotFound as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "A player account does not exist") from exc
    return {"awarded": True}


@app.post("/create_service_account", dependencies=[Depends(verify_localhost)], status_code=status.HTTP_201_CREATED)
async def create_service_account(account: ServiceAccount):
    name = account.name
    doc = await db.collection(SERVICE_COLLECTION).document(name).get()
    if doc.exists:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Service account already exists"
        )
    exp = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=30)
    token = Token.create_access_token(name, Role.SERVICE, exp)
    try:
        await db.collection(SERVICE_COLLECTION).document(name).create({
            "password": hash_password(account.password)
            })
    except google.cloud.exceptions.Conflict as e:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Service account already exists"
        )
    
    return {"access_token": token}

@app.post("/sign_in_service_account", status_code=status.HTTP_200_OK)
async def sign_in_service_account(account: ServiceAccount):
    name = account.name
    pw = account.password
    doc = db.collection(SERVICE_COLLECTION).document(name)

    service_account = await doc.get()

    # service account does not exist / wrong password
    if not service_account.exists or not verify_password(pw, service_account.get("password")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Wrong name or password"
        )

    exp = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=30)
    token = Token.create_access_token(name, Role.SERVICE, exp)
    
    return {"access_token": token}

@app.get("/health")
async def health_check():
    return "I'm alive"



# @app.get("/test_db")
# async def test_db():
#     doc = await db.collection(DB_COLLECTION).document("admin123").get()
#     return doc.to_dict()

# @app.get("/test_token_verify")
# async def test_token(credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
#     claims = Token.verify_access_token(credentials.credentials)

#     if claims is None:
#         raise HTTPException(
#             status_code=status.HTTP_401_UNAUTHORIZED,
#             detail="Access token invalid or expired"
#         )
#     return claims
