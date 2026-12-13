"""FastAPI application entrypoint."""

from fastapi import FastAPI

from app.routers.auth import router as auth_router
from app.routers.bookings import router as bookings_router
from app.routers.events import router as events_router

app = FastAPI()
app.include_router(auth_router)
app.include_router(events_router)
app.include_router(bookings_router)
