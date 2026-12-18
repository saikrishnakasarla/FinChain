@echo off
setlocal
set ROOT_DIR=%~dp0

echo === Starting FinChain Forge 2K26 ===

echo [1/5] Launching Hardhat Local Blockchain Node (Port 8545)...
start "FinChain Hardhat Node" cmd /k "cd /d "%ROOT_DIR%contracts" && npx hardhat node"

echo Waiting 5 seconds for Hardhat RPC node to initialize...
timeout /t 5 /nobreak > nul

echo [2/5] Deploying LoanPlatform Smart Contract...
cd /d "%ROOT_DIR%contracts"
call npx hardhat run scripts/deploy.js --network localhost

echo [3/5] Launching Python FastAPI ML Service (Port 8000)...
if exist "%ROOT_DIR%ml-service\.venv\Scripts\python.exe" (
    start "FinChain ML API" cmd /k "cd /d "%ROOT_DIR%ml-service" && .venv\Scripts\python.exe predict_api.py"
) else (
    start "FinChain ML API" cmd /k "cd /d "%ROOT_DIR%ml-service" && python predict_api.py"
)

echo [4/5] Launching Express Backend Server (Port 5000)...
start "FinChain Backend" cmd /k "cd /d "%ROOT_DIR%backend" && node server.js"

echo [5/5] Launching React Vite Frontend (Port 5173)...
start "FinChain Frontend" cmd /k "cd /d "%ROOT_DIR%frontend" && npm run dev"

echo.
echo All services launched!
echo   Frontend UI:  http://localhost:5173
echo   Backend API:  http://localhost:5000
echo   ML XAI API:   http://localhost:8000/docs
echo   Hardhat RPC:  http://127.0.0.1:8545
pause
