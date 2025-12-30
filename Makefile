# ClickUp Sync Service - Makefile
# Essential Docker Compose commands for development

.PHONY: help up down logs health clean

# Default target - show help
help:
@echo "ClickUp Sync Service - Available Commands:"
@echo ""
@echo "  make up      - Start all services"
@echo "  make down    - Stop all services"
@echo "  make logs    - View logs from all services (Ctrl+C to exit)"
@echo "  make health  - Check service health"
@echo "  make clean   - Stop and remove containers + volumes"
@echo ""
@echo "URLs:"
@echo "  - Simulator:  http://localhost:3000"
@echo "  - Sync UI:    http://localhost:4000"
@echo "  - pgAdmin:    http://localhost:5050"

# Start all services in detached mode
up:
@echo "Starting all services..."
@docker-compose up -d
@echo "Services started!"
@echo "  - Simulator:  http://localhost:3000"
@echo "  - Sync UI:    http://localhost:4000"
@echo "  - pgAdmin:    http://localhost:5050"

# Stop all services
down:
@echo "Stopping all services..."
@docker-compose down
@echo "Services stopped!"

# Follow logs from all services
logs:
@echo "Following logs (Ctrl+C to exit)..."
@docker-compose logs -f

# Check health of all services
health:
@echo "Checking service health..."
@curl -s http://localhost:4000/health > /dev/null 2>&1 && echo "Sync Service:  http://localhost:4000" || echo "Sync Service not responding"
@curl -s http://localhost:3000/health > /dev/null 2>&1 && echo "Simulator:     http://localhost:3000" || echo "Simulator not responding"
@docker exec clickup-postgres pg_isready -U clickup > /dev/null 2>&1 && echo "PostgreSQL:    Ready" || echo "PostgreSQL not responding"

# Stop and remove containers + volumes
clean:
@echo "Cleaning up containers and volumes..."
@docker-compose down -v
@echo "Containers and volumes removed!"
