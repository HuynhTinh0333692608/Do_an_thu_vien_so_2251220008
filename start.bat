@echo off
chcp 65001 >nul
title Thu vien So AI - Khoi dong he thong
cd /d "%~dp0"
echo Dang khoi dong He thong Quan ly Thu vien So AI (Backend + Frontend)...
echo Trinh duyet se mo tai http://localhost:5173
start "" http://localhost:5173
npm run dev
pause
