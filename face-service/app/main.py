from fastapi import Depends, FastAPI

from .routes import face, health
from .security import log_mode, require_service_token

app = FastAPI(
    title="Attendance Face Recognition Service",
    description="Face detection, quality checks, embedding generation and matching "
                "for the AI Face Recognition Attendance System. Internal service: "
                "only the backend should be able to reach it.",
    version="2.0.0",
)

app.include_router(health.router, prefix="/api", tags=["health"])
log_mode()

# /api/health stays open so the host can probe it; everything that touches faces is guarded.
app.include_router(face.router, prefix="/api/face", tags=["face"],
                   dependencies=[Depends(require_service_token)])


@app.get("/")
def root():
    return {"service": "face-recognition-ai-service", "docs": "/docs"}
