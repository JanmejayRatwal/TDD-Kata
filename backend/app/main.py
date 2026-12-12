"""FastAPI application entrypoint."""

from fastapi import FastAPI

# Exposed as a minimal ASGI instance before routers or business logic are added.
app = FastAPI()
