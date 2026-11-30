.PHONY: dev engine web test test-engine test-web bench install

install:
	cd engine && python3.11 -m venv .venv && .venv/bin/pip install -e ".[dev]"
	cd web && npm ci

engine:
	cd engine && .venv/bin/uvicorn guitarea.api:app --reload --port 8000

web:
	cd web && npm run dev

dev:
	docker compose up --build

test: test-engine test-web

test-engine:
	cd engine && .venv/bin/pytest -q

test-web:
	cd web && npm test -- --run

bench:
	cd engine && .venv/bin/python -m bench.run
