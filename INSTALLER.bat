@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==================================================
echo   Installation de Gravity Sante
echo ==================================================
where node >nul 2>nul || (echo Node.js est introuvable. Installez-le depuis https://nodejs.org puis relancez. & pause & exit /b 1)
echo.
echo [1/3] Telechargement des dependances (environ 400 Mo, quelques minutes)...
call npm install --no-audit --no-fund
if errorlevel 1 (echo ERREUR pendant npm install. & pause & exit /b 1)
echo.
if not exist ".env.local" (
  echo [2/3] Fichier .env.local absent : les cles Supabase ne sont pas encore configurees.
  echo       Claude va le creer pour vous une fois Supabase connecte, ou copiez .env.example en .env.local.
  pause
  exit /b 0
)
echo [2/3] Cles Supabase trouvees.
echo.
echo [3/3] Demarrage de l application sur http://localhost:3000 ...
start "" http://localhost:3000/inscription
call npm run dev
pause
