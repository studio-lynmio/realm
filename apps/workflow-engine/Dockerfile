FROM python:3.12-slim

# Install uv for fast, reliable package management
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

WORKDIR /app

# Copy dependency manifests first for layer caching
COPY pyproject.toml uv.lock README.md ./

# Install dependencies into project virtualenv
RUN uv sync --frozen --no-dev

# Copy application source code and fixtures
COPY src/ ./src/
COPY fixtures/ ./fixtures/

ENV PATH="/app/.venv/bin:$PATH"
ENV PYTHONUNBUFFERED=1

EXPOSE 8090

CMD ["uvicorn", "workflow_engine.app:app", "--host", "0.0.0.0", "--port", "8090"]
