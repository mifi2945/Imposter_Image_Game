from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from google.api_core.exceptions import GoogleAPICallError, NotFound
from ..logging import logger
from ..models import UploadEvent, UploadedImage
from ..proxies.orchestrator import OrchestratorProxy, get_orchestrator_proxy
from ..storage import ImageStore, get_image_store


MAX_IMAGE_BYTES = 10 * 1024 * 1024 # 10 MiB
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}


router = APIRouter(prefix="/files", tags=["Files"])



@router.post("/", response_model=UploadedImage, status_code=status.HTTP_201_CREATED)
async def upload_image(
    file: UploadFile = File(),
    lobby_id: str = Form(),
    round: int = Form(ge=1),
    authorization: str = Header(),
    store: ImageStore = Depends(get_image_store),
    orchestrator_proxy: OrchestratorProxy = Depends(get_orchestrator_proxy),
):
    """Store an image and return its key for later retrieval."""
    if file.content_type not in IMAGE_TYPES:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Unsupported image type")

    data = await file.read(MAX_IMAGE_BYTES + 1)
    if not data:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Image is empty")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Image exceeds 10 MiB")

    image_key = uuid4()
    try:
        await run_in_threadpool(
            store.upload, image_key, data, file.content_type, lobby_id, round
        )
    except GoogleAPICallError:
        logger.exception("Could not upload image %s", image_key)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Image storage unavailable") from None

    try:
        await orchestrator_proxy.notify_upload(
            UploadEvent(image_key=image_key, lobby_id=lobby_id, round=round), authorization
        )
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code < 500:
            logger.warning(
                "upload_rejected image_key=%s lobby_id=%s round=%s status=%s",
                image_key, lobby_id, round, exc.response.status_code,
            )
            try:
                await run_in_threadpool(store.delete, image_key)
            except GoogleAPICallError:
                logger.exception("Could not remove rejected image %s", image_key)
            raise HTTPException(exc.response.status_code, "Orchestrator rejected the upload") from exc
        logger.error("upload_notification_failed image_key=%s status=%s", image_key, exc.response.status_code)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Orchestrator notification failed") from exc
    except httpx.HTTPError as exc:
        logger.error("upload_notification_failed image_key=%s error=%s", image_key, type(exc).__name__)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Orchestrator unavailable") from exc
    logger.info("image_uploaded image_key=%s lobby_id=%s round=%s", image_key, lobby_id, round)
    return UploadedImage(image_key=image_key)


@router.get("/{image_key}")
async def download_image(
    image_key: UUID, store: ImageStore = Depends(get_image_store)
):
    """Return a stored image by key."""
    try:
        data, content_type = await run_in_threadpool(store.download, image_key)
    except NotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Image not found") from None
    except GoogleAPICallError:
        logger.exception("Could not download image %s", image_key)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Image storage unavailable") from None
    return Response(
        content=data,
        media_type=content_type,
        headers={"Cache-Control": "private, no-store"},
    )



@router.delete("/{image_key}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_image(
    image_key: UUID, store: ImageStore = Depends(get_image_store)
):
    """Remove a stored image by key."""
    try:
        await run_in_threadpool(store.delete, image_key)
    except NotFound:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Image not found") from None
    except GoogleAPICallError:
        logger.exception("Could not delete image %s", image_key)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Image storage unavailable") from None
    logger.info("image_deleted image_key=%s", image_key)
