# ClickUp Sync Service - PowerShell Commands
# Provides common Docker Compose commands for development on Windows

param(
    [Parameter(Position=0)]
    [string]$Command = "help"
)

function Show-Help {
    Write-Host "ClickUp Sync Service - Available Commands:" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "  .\run.ps1 up      - Start all services" -ForegroundColor Green
    Write-Host "  .\run.ps1 down    - Stop all services" -ForegroundColor Yellow
    Write-Host "  .\run.ps1 logs    - View logs from all services (Ctrl+C to exit)" -ForegroundColor Magenta
    Write-Host "  .\run.ps1 health  - Check service health" -ForegroundColor Cyan
    Write-Host "  .\run.ps1 clean   - Stop and remove containers + volumes" -ForegroundColor Red
    Write-Host ""
    Write-Host "URLs:" -ForegroundColor Gray
    Write-Host "  - Simulator:  http://localhost:3000" -ForegroundColor Gray
    Write-Host "  - Sync UI:    http://localhost:4000" -ForegroundColor Gray
    Write-Host "  - pgAdmin:    http://localhost:5050" -ForegroundColor Gray
}

function Start-Services {
    Write-Host "Starting all services..." -ForegroundColor Green
    docker-compose up -d
    Write-Host "✅ Services started!" -ForegroundColor Green
    Write-Host "   - Simulator:  http://localhost:3000" -ForegroundColor Cyan
    Write-Host "   - Sync UI:    http://localhost:4000" -ForegroundColor Cyan
    Write-Host "   - pgAdmin:    http://localhost:5050" -ForegroundColor Cyan
}

function Stop-Services {
    Write-Host "Stopping all services..." -ForegroundColor Yellow
    docker-compose down
    Write-Host "✅ Services stopped!" -ForegroundColor Green
}

function Show-Logs {
    Write-Host "Following logs (Ctrl+C to exit)..." -ForegroundColor Magenta
    docker-compose logs -f
}

function Check-Health {
    Write-Host "Checking service health..." -ForegroundColor Cyan
    
    try {
        $sync = Invoke-RestMethod -Uri "http://localhost:4000/health" -ErrorAction Stop
        Write-Host "✅ Sync Service:  http://localhost:4000" -ForegroundColor Green
    } catch {
        Write-Host "❌ Sync Service not responding" -ForegroundColor Red
    }
    
    try {
        Invoke-RestMethod -Uri "http://localhost:3000/health" -ErrorAction Stop | Out-Null
        Write-Host "✅ Simulator:     http://localhost:3000" -ForegroundColor Green
    } catch {
        Write-Host "❌ Simulator not responding" -ForegroundColor Red
    }
    
    $pgResult = docker exec clickup-postgres pg_isready -U clickup 2>&1
    if ($LASTEXITCODE -eq 0) {
        Write-Host "✅ PostgreSQL:    Ready" -ForegroundColor Green
    } else {
        Write-Host "❌ PostgreSQL not responding" -ForegroundColor Red
    }
}

function Clean-Containers {
    Write-Host "Cleaning up containers and volumes..." -ForegroundColor Yellow
    docker-compose down -v
    Write-Host "✅ Containers and volumes removed!" -ForegroundColor Green
}

# Command routing
switch ($Command.ToLower()) {
    "help" { Show-Help }
    "up" { Start-Services }
    "down" { Stop-Services }
    "logs" { Show-Logs }
    "health" { Check-Health }
    "clean" { Clean-Containers }
    default {
        Write-Host "Unknown command: $Command" -ForegroundColor Red
        Write-Host ""
        Show-Help
    }
}
