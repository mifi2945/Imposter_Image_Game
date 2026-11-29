import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routes.lobbies_router import router as lobbies_router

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

app.include_router(lobbies_router)


@app.get("/")
@app.get("/health")
async def root() -> dict[str, str]:
    return {"message": "Lobby service is running"}
