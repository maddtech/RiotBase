from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.sentry_init import init_sentry

# Initialize Sentry before constructing FastAPI or mounting routers
init_sentry()

from app.modules.ledger import router as ledger_router
from app.modules.rolodex import router as rolodex_router
from app.routers import auth, bands, calendar_venues, songs_setlists, utilities_admin

app = FastAPI(title=settings.APP_NAME, version="1.3.0")

app.include_router(auth.router)
app.include_router(bands.router)
app.include_router(songs_setlists.router)
app.include_router(calendar_venues.router)
app.include_router(utilities_admin.router)
app.include_router(ledger_router)
app.include_router(rolodex_router)

@app.get("/api/v1/health")
def health_check():
    return {"status": "ok"}


# Serve compiled Vite frontend if present (in Docker/LXC production builds)
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
if STATIC_DIR.exists():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API route not found")
        # full_path is untrusted: "../" segments or a leading "/" can escape STATIC_DIR,
        # so only serve files whose fully resolved path is still inside it.
        try:
            candidate = (STATIC_DIR / full_path).resolve()
            if candidate.is_relative_to(STATIC_DIR) and candidate.is_file():
                return FileResponse(candidate)
        except (OSError, ValueError):
            pass  # Malformed paths (null bytes, overlong names) fall through to the SPA
        return FileResponse(STATIC_DIR / "index.html")