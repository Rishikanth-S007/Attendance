"""
Shared-secret guard for the face endpoints.

On a private network the face service only needs to be unreachable from the
outside. Free hosting tiers have no private network, so the service ends up on
a public URL; this guard makes sure only the backend (which knows the token)
can use it. Face embeddings are biometric data, so an open endpoint is not an
option.

Behaviour:
  * FACE_SERVICE_TOKEN unset  -> guard disabled (local dev and docker-compose,
    where the service is not published). A warning is logged once at start-up.
  * FACE_SERVICE_TOKEN set    -> every guarded request needs a matching
    `X-Service-Token` header, compared in constant time.
"""
import hmac
import logging
import os

from fastapi import Header, HTTPException

log = logging.getLogger("face-service.security")


def configured_token() -> str:
    return os.environ.get("FACE_SERVICE_TOKEN", "").strip()


def log_mode() -> None:
    if configured_token():
        log.info("FACE_SERVICE_TOKEN is set: face endpoints require X-Service-Token")
    else:
        log.warning("FACE_SERVICE_TOKEN is NOT set: face endpoints are open. "
                    "Only acceptable when the service is not reachable from outside.")


def require_service_token(x_service_token: str = Header(default="")) -> None:
    token = configured_token()
    if not token:
        return
    if not hmac.compare_digest(x_service_token.encode(), token.encode()):
        raise HTTPException(status_code=401, detail="Missing or invalid service token")
