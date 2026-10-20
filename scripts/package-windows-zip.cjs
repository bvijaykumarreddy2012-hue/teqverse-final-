const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const JSZip = require('jszip');

/**
 * TEQVERSE School Management ERP — Native Windows x64 Server/Host, NSIS Installer & ZIP Builder
 *
 * Architecture:
 *   1. Compiles `TEQVERSE_School_ERP.exe` (Win32 PE32+ x86-64 GUI executable) using MinGW-w64
 *      (`x86_64-w64-mingw32-gcc` + `windres`) linked only against standard Windows OS DLLs
 *      (`ws2_32.dll`, `shell32.dll`, `user32.dll`, `kernel32.dll`).
 *   2. `TEQVERSE_School_ERP.exe` includes an embedded native WinSock2 HTTP/1.1 + Local JSON
 *      Persistence server on `http://127.0.0.1:3000` serving the compiled `dist/` SPA and
 *      persisting `/api/local/state` to `%LOCALAPPDATA%\TEQVERSE\local-erp-db.json`.
 *      - If `node_modules\electron\dist\electron.exe` is present locally, it launches Electron.
 *      - Otherwise, it runs its own built-in native WinSock2 HTTP server on 127.0.0.1:3000
 *        and opens the application in a chromeless Microsoft Edge App window (`msedge.exe --app=http://127.0.0.1:3000`)
 *        or the system default browser, requiring ZERO external Electron or Node.js installation.
 *   3. Compiles `TEQVERSE_School_ERP_Setup.exe` using NSIS (`makensis`) with LZMA solid compression,
 *      bundling `TEQVERSE_School_ERP.exe`, `dist/`, `public/`, `desktop-server.cjs`, `electron/`,
 *      Start Menu & Desktop shortcuts, Registry keys, and `Uninstall.exe`.
 */
function compileWin32LauncherExe(workDir, rootDir) {
  console.log('[1/4] Compiling native Win32 x64 application host & embedded HTTP server (TEQVERSE_School_ERP.exe)...');
  const cSourcePath = path.join(workDir, 'launcher.c');
  const rcSourcePath = path.join(workDir, 'launcher.rc');
  const resObjPath = path.join(workDir, 'launcher_res.o');
  const outExePath = path.join(workDir, 'TEQVERSE_School_ERP.exe');

  const icoPath = path.join(rootDir, 'public', 'School_ERP.ico').replace(/\\/g, '/');
  const hasIco = fs.existsSync(icoPath);

  const rcContent = `#include <windows.h>
${hasIco ? `1 ICON "${icoPath}"` : ''}
1 VERSIONINFO
FILEVERSION 1,0,0,0
PRODUCTVERSION 1,0,0,0
FILEOS 0x40004
FILETYPE 0x1
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904B0"
    BEGIN
      VALUE "CompanyName", "TEQVERSE\\0"
      VALUE "FileDescription", "TEQVERSE School Management ERP Native Windows Host\\0"
      VALUE "FileVersion", "1.0.0.0\\0"
      VALUE "InternalName", "TEQVERSE_School_ERP\\0"
      VALUE "LegalCopyright", "Copyright (C) 2026 TEQVERSE. All rights reserved.\\0"
      VALUE "OriginalFilename", "TEQVERSE_School_ERP.exe\\0"
      VALUE "ProductName", "TEQVERSE School Management ERP\\0"
      VALUE "ProductVersion", "1.0.0\\0"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x0409, 1200
  END
END
`;
  fs.writeFileSync(rcSourcePath, rcContent, 'utf-8');

  const cContent = `#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <shellapi.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int file_exists(const char *path) {
    DWORD attr = GetFileAttributesA(path);
    return (attr != INVALID_FILE_ATTRIBUTES && !(attr & FILE_ATTRIBUTE_DIRECTORY));
}

static const char* get_mime_type(const char *path) {
    const char *ext = strrchr(path, '.');
    if (!ext) return "application/octet-stream";
    if (_stricmp(ext, ".html") == 0) return "text/html; charset=utf-8";
    if (_stricmp(ext, ".js") == 0 || _stricmp(ext, ".mjs") == 0) return "application/javascript; charset=utf-8";
    if (_stricmp(ext, ".css") == 0) return "text/css; charset=utf-8";
    if (_stricmp(ext, ".json") == 0) return "application/json; charset=utf-8";
    if (_stricmp(ext, ".svg") == 0) return "image/svg+xml";
    if (_stricmp(ext, ".png") == 0) return "image/png";
    if (_stricmp(ext, ".jpg") == 0 || _stricmp(ext, ".jpeg") == 0) return "image/jpeg";
    if (_stricmp(ext, ".ico") == 0) return "image/x-icon";
    if (_stricmp(ext, ".woff2") == 0) return "font/woff2";
    if (_stricmp(ext, ".woff") == 0) return "font/woff";
    return "application/octet-stream";
}

static void get_local_db_path(char *outBuf, size_t maxLen) {
    char appData[MAX_PATH];
    DWORD len = GetEnvironmentVariableA("LOCALAPPDATA", appData, MAX_PATH);
    if (len > 0 && len < MAX_PATH) {
        char dirPath[MAX_PATH];
        snprintf(dirPath, sizeof(dirPath), "%s\\\\TEQVERSE", appData);
        CreateDirectoryA(dirPath, NULL);
        snprintf(outBuf, maxLen, "%s\\\\local-erp-db.json", dirPath);
    } else {
        CreateDirectoryA("data", NULL);
        snprintf(outBuf, maxLen, "data\\\\local-erp-db.json");
    }
}

static void send_json_response(SOCKET client, int status, const char *statusText, const char *jsonBody) {
    char header[512];
    int bodyLen = (int)strlen(jsonBody);
    int hdrLen = snprintf(
        header, sizeof(header),
        "HTTP/1.1 %d %s\\r\\n"
        "Content-Type: application/json; charset=utf-8\\r\\n"
        "Access-Control-Allow-Origin: *\\r\\n"
        "Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\\r\\n"
        "Access-Control-Allow-Headers: Content-Type, Authorization, X-Institution-Id\\r\\n"
        "Content-Length: %d\\r\\n"
        "Connection: close\\r\\n\\r\\n",
        status, statusText, bodyLen
    );
    send(client, header, hdrLen, 0);
    if (bodyLen > 0) {
        send(client, jsonBody, bodyLen, 0);
    }
}

static void serve_static_file(SOCKET client, const char *relPath) {
    char fullPath[MAX_PATH];
    snprintf(fullPath, sizeof(fullPath), "dist\\\\%s", relPath);
    for (char *p = fullPath; *p; ++p) {
        if (*p == '/') *p = '\\\\';
    }

    if (!file_exists(fullPath)) {
        snprintf(fullPath, sizeof(fullPath), "public\\\\%s", relPath);
        for (char *p = fullPath; *p; ++p) {
            if (*p == '/') *p = '\\\\';
        }
    }

    if (!file_exists(fullPath)) {
        snprintf(fullPath, sizeof(fullPath), "dist\\\\index.html");
    }

    FILE *fp = fopen(fullPath, "rb");
    if (!fp) {
        const char *notFound = "{\\"error\\":\\"Asset not found\\"}";
        send_json_response(client, 404, "Not Found", notFound);
        return;
    }

    fseek(fp, 0, SEEK_END);
    long fileSize = ftell(fp);
    fseek(fp, 0, SEEK_SET);

    const char *mime = get_mime_type(fullPath);
    char header[512];
    int hdrLen = snprintf(
        header, sizeof(header),
        "HTTP/1.1 200 OK\\r\\n"
        "Content-Type: %s\\r\\n"
        "Content-Length: %ld\\r\\n"
        "Cache-Control: no-cache\\r\\n"
        "Connection: close\\r\\n\\r\\n",
        mime, fileSize
    );
    send(client, header, hdrLen, 0);

    char buf[8192];
    size_t n;
    while ((n = fread(buf, 1, sizeof(buf), fp)) > 0) {
        send(client, buf, (int)n, 0);
    }
    fclose(fp);
}

static void handle_http_client(SOCKET client) {
    char *reqBuf = (char *)malloc(65536);
    if (!reqBuf) {
        closesocket(client);
        return;
    }

    int received = recv(client, reqBuf, 65535, 0);
    if (received <= 0) {
        free(reqBuf);
        closesocket(client);
        return;
    }
    reqBuf[received] = '\\0';

    char method[16] = {0};
    char uri[512] = {0};
    sscanf(reqBuf, "%15s %511s", method, uri);

    char *qmark = strchr(uri, '?');
    if (qmark) *qmark = '\\0';

    if (_stricmp(method, "OPTIONS") == 0) {
        send_json_response(client, 200, "OK", "{}");
        free(reqBuf);
        closesocket(client);
        return;
    }

    if (strcmp(uri, "/api/health") == 0) {
        send_json_response(
            client, 200, "OK",
            "{\\"status\\":\\"healthy\\",\\"mode\\":\\"Win32-Native-Embedded-Server\\",\\"offlineReady\\":true,\\"cloudUrl\\":\\"https://school-management-software-bice.vercel.app\\"}"
        );
    } else if (strcmp(uri, "/api/sync/status") == 0) {
        send_json_response(
            client, 200, "OK",
            "{\\"online\\":true,\\"mode\\":\\"local-first\\",\\"cloudTarget\\":\\"https://school-management-software-bice.vercel.app\\"}"
        );
    } else if (strcmp(uri, "/api/vpn/status") == 0) {
        send_json_response(
            client, 200, "OK",
            "{\\"status\\":\\"STANDBY\\",\\"tunnel\\":\\"WireGuard-Campus-Mesh\\",\\"localIp\\":\\"10.8.0.2\\"}"
        );
    } else if (strcmp(uri, "/api/local/state") == 0) {
        char dbPath[MAX_PATH];
        get_local_db_path(dbPath, sizeof(dbPath));
        if (_stricmp(method, "POST") == 0) {
            char *body = strstr(reqBuf, "\\r\\n\\r\\n");
            if (body) {
                body += 4;
                FILE *fp = fopen(dbPath, "wb");
                if (fp) {
                    fwrite(body, 1, strlen(body), fp);
                    fclose(fp);
                }
            }
            send_json_response(client, 200, "OK", "{\\"success\\":true}");
        } else {
            FILE *fp = fopen(dbPath, "rb");
            if (!fp) {
                send_json_response(client, 200, "OK", "{}");
            } else {
                fseek(fp, 0, SEEK_END);
                long sz = ftell(fp);
                fseek(fp, 0, SEEK_SET);
                char *json = (char *)malloc(sz + 1);
                if (json) {
                    size_t r = fread(json, 1, sz, fp);
                    json[r] = '\\0';
                    send_json_response(client, 200, "OK", json);
                    free(json);
                } else {
                    send_json_response(client, 200, "OK", "{}");
                }
                fclose(fp);
            }
        }
    } else {
        const char *rel = (uri[0] == '/') ? (uri + 1) : uri;
        if (rel[0] == '\\0' || strstr(rel, "..") != NULL) {
            rel = "index.html";
        }
        serve_static_file(client, rel);
    }

    free(reqBuf);
    closesocket(client);
}

static void launch_app_window(void) {
    HINSTANCE res = ShellExecuteA(NULL, "open", "msedge.exe", "--app=http://127.0.0.1:3000", NULL, SW_SHOWNORMAL);
    if ((INT_PTR)res <= 32) {
        ShellExecuteA(NULL, "open", "http://127.0.0.1:3000", NULL, NULL, SW_SHOWNORMAL);
    }
}

int WINAPI WinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, LPSTR lpCmdLine, int nCmdShow) {
    (void)hInstance;
    (void)hPrevInstance;
    (void)lpCmdLine;
    (void)nCmdShow;

    char exePath[MAX_PATH];
    if (GetModuleFileNameA(NULL, exePath, MAX_PATH) == 0) {
        return 1;
    }

    char *lastSlash = strrchr(exePath, '\\\\');
    if (lastSlash != NULL) {
        *lastSlash = '\\0';
        SetCurrentDirectoryA(exePath);
    }

    /* 1. If local Electron runtime exists in node_modules, launch it directly */
    if (file_exists("node_modules\\\\electron\\\\dist\\\\electron.exe")) {
        STARTUPINFOA si;
        PROCESS_INFORMATION pi;
        ZeroMemory(&si, sizeof(si));
        si.cb = sizeof(si);
        ZeroMemory(&pi, sizeof(pi));
        char cmdLine[] = "\\"node_modules\\\\electron\\\\dist\\\\electron.exe\\" .";
        if (CreateProcessA(NULL, cmdLine, NULL, NULL, FALSE, 0, NULL, exePath, &si, &pi)) {
            CloseHandle(pi.hProcess);
            CloseHandle(pi.hThread);
            return 0;
        }
    }

    /* 2. Start embedded native WinSock2 HTTP + Local Persistence Server on 127.0.0.1:3000 */
    WSADATA wsa;
    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {
        return 1;
    }

    SOCKET serverSock = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (serverSock == INVALID_SOCKET) {
        WSACleanup();
        return 1;
    }

    int opt = 1;
    setsockopt(serverSock, SOL_SOCKET, SO_REUSEADDR, (const char *)&opt, sizeof(opt));

    struct sockaddr_in addr;
    ZeroMemory(&addr, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = inet_addr("127.0.0.1");
    addr.sin_port = htons(3000);

    if (bind(serverSock, (struct sockaddr *)&addr, sizeof(addr)) == SOCKET_ERROR) {
        /* Port 3000 is already bound by an active TEQVERSE instance; open window and exit */
        closesocket(serverSock);
        WSACleanup();
        launch_app_window();
        return 0;
    }

    if (listen(serverSock, SOMAXCONN) == SOCKET_ERROR) {
        closesocket(serverSock);
        WSACleanup();
        return 1;
    }

    launch_app_window();

    while (1) {
        SOCKET clientSock = accept(serverSock, NULL, NULL);
        if (clientSock == INVALID_SOCKET) {
            break;
        }
        handle_http_client(clientSock);
    }

    closesocket(serverSock);
    WSACleanup();
    return 0;
}
`;
  fs.writeFileSync(cSourcePath, cContent, 'utf-8');

  execFileSync('x86_64-w64-mingw32-windres', [rcSourcePath, '-O', 'coff', '-o', resObjPath], { stdio: 'inherit' });
  execFileSync('x86_64-w64-mingw32-gcc', [
    '-O2',
    '-Wall',
    '-mwindows',
    '-s',
    cSourcePath,
    resObjPath,
    '-lws2_32',
    '-lshell32',
    '-luser32',
    '-lkernel32',
    '-o',
    outExePath
  ], { stdio: 'inherit' });

  return outExePath;
}

function buildNsisInstaller(workDir, rootDir, compiledLauncherExe, outSetupExePath) {
  console.log('[2/4] Preparing staging payload and compiling NSIS Windows Setup Installer (makensis)...');
  const stageDir = path.join(workDir, 'stage');
  fs.mkdirSync(stageDir, { recursive: true });

  // Copy compiled native Win32 server/host EXE
  fs.copyFileSync(compiledLauncherExe, path.join(stageDir, 'TEQVERSE_School_ERP.exe'));

  // Copy core desktop scripts & metadata
  for (const file of ['desktop-server.cjs', 'package.json', 'START_DESKTOP.cmd', 'INSTALL.cmd', 'BUILD_CLIENT.cmd', 'LICENSE.txt']) {
    const src = path.join(rootDir, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(stageDir, file));
    }
  }

  // Copy electron directory
  const electronDir = path.join(rootDir, 'electron');
  if (fs.existsSync(electronDir)) {
    fs.mkdirSync(path.join(stageDir, 'electron'), { recursive: true });
    for (const f of fs.readdirSync(electronDir)) {
      fs.copyFileSync(path.join(electronDir, f), path.join(stageDir, 'electron', f));
    }
  }

  // Recursive helper excluding downloads directory
  function copyTreeFiltered(src, dest) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      if (entry.name === 'downloads') continue;
      const sPath = path.join(src, entry.name);
      const dPath = path.join(dest, entry.name);
      if (entry.isDirectory()) {
        copyTreeFiltered(sPath, dPath);
      } else {
        fs.copyFileSync(sPath, dPath);
      }
    }
  }

  if (fs.existsSync(path.join(rootDir, 'public'))) {
    copyTreeFiltered(path.join(rootDir, 'public'), path.join(stageDir, 'public'));
  }
  if (fs.existsSync(path.join(rootDir, 'dist'))) {
    copyTreeFiltered(path.join(rootDir, 'dist'), path.join(stageDir, 'dist'));
  }

  const icoPath = path.join(rootDir, 'public', 'School_ERP.ico');
  const hasIco = fs.existsSync(icoPath);
  const licensePath = path.join(rootDir, 'LICENSE.txt');
  const hasLicense = fs.existsSync(licensePath);

  const nsiScriptPath = path.join(workDir, 'TEQVERSE_ERP_Installer.nsi');
  const nsiContent = `!include "MUI2.nsh"

Name "TEQVERSE School Management ERP"
OutFile "${outSetupExePath}"
InstallDir "$PROGRAMFILES64\\TEQVERSE School Management ERP"
InstallDirRegKey HKLM "Software\\TEQVERSE\\SchoolERP" "Install_Dir"
RequestExecutionLevel admin
SetCompressor /SOLID lzma

VIProductVersion "1.0.0.0"
VIAddVersionKey "ProductName" "TEQVERSE School Management ERP"
VIAddVersionKey "CompanyName" "TEQVERSE"
VIAddVersionKey "FileDescription" "TEQVERSE School Management ERP Windows x64 Setup"
VIAddVersionKey "FileVersion" "1.0.0.0"
VIAddVersionKey "LegalCopyright" "Copyright (C) 2026 TEQVERSE"

${hasIco ? `!define MUI_ICON "${icoPath}"\n!define MUI_UNICON "${icoPath}"` : ''}
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\\TEQVERSE_School_ERP.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch TEQVERSE School Management ERP"

!insertmacro MUI_PAGE_WELCOME
${hasLicense ? `!insertmacro MUI_PAGE_LICENSE "${licensePath}"` : ''}
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "TEQVERSE School ERP Core Application" SecCore
  SetOutPath "$INSTDIR"
  File /r "${stageDir}\\*.*"

  WriteRegStr HKLM "Software\\TEQVERSE\\SchoolERP" "Install_Dir" "$INSTDIR"
  WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\TEQVERSE_School_ERP" "DisplayName" "TEQVERSE School Management ERP"
  WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\TEQVERSE_School_ERP" "Publisher" "TEQVERSE"
  WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\TEQVERSE_School_ERP" "DisplayVersion" "1.0.0"
  WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\TEQVERSE_School_ERP" "UninstallString" '"$INSTDIR\\Uninstall.exe"'
  WriteRegDWORD HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\TEQVERSE_School_ERP" "NoModify" 1
  WriteRegDWORD HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\TEQVERSE_School_ERP" "NoRepair" 1
  WriteUninstaller "$INSTDIR\\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\\TEQVERSE School ERP"
  CreateShortCut "$SMPROGRAMS\\TEQVERSE School ERP\\TEQVERSE School Management ERP.lnk" "$INSTDIR\\TEQVERSE_School_ERP.exe" "" "$INSTDIR\\public\\School_ERP.ico" 0
  CreateShortCut "$SMPROGRAMS\\TEQVERSE School ERP\\Uninstall TEQVERSE School ERP.lnk" "$INSTDIR\\Uninstall.exe"
  CreateShortCut "$DESKTOP\\TEQVERSE School ERP.lnk" "$INSTDIR\\TEQVERSE_School_ERP.exe" "" "$INSTDIR\\public\\School_ERP.ico" 0
SectionEnd

Section "Uninstall"
  DeleteRegKey HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\TEQVERSE_School_ERP"
  DeleteRegKey HKLM "Software\\TEQVERSE\\SchoolERP"

  Delete "$DESKTOP\\TEQVERSE School ERP.lnk"
  Delete "$SMPROGRAMS\\TEQVERSE School ERP\\*.*"
  RMDir "$SMPROGRAMS\\TEQVERSE School ERP"

  RMDir /r "$INSTDIR"
SectionEnd
`;
  fs.writeFileSync(nsiScriptPath, nsiContent, 'utf-8');

  execFileSync('makensis', ['-V2', nsiScriptPath], { stdio: 'inherit' });
  return nsiContent;
}

async function packageWindowsRelease() {
  console.log('================================================================');
  console.log('  TEQVERSE School Management ERP — Windows Native Packaging');
  console.log('================================================================');

  const rootDir = process.cwd();
  const outDir = path.join(rootDir, 'public', 'downloads');
  fs.mkdirSync(outDir, { recursive: true });

  const workDir = path.join(rootDir, 'dist-win-build');
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });

  // 1. Compile genuine Win32 x64 server/host executable
  const compiledExePath = compileWin32LauncherExe(workDir, rootDir);
  const peExeBuffer = fs.readFileSync(compiledExePath);

  // 2. Compile genuine NSIS Windows Setup Installer (TEQVERSE_School_ERP_Setup.exe)
  const setupExePath = path.join(outDir, 'TEQVERSE_School_ERP_Setup.exe');
  const nsiScriptContent = buildNsisInstaller(workDir, rootDir, compiledExePath, setupExePath);

  // 3. Build portable Windows x64 ZIP package
  console.log('[3/4] Packaging portable Windows x64 ZIP archive...');
  const zip = new JSZip();
  zip.file('TEQVERSE_School_ERP.exe', peExeBuffer, { binary: true });

  const vbsLauncher = `' TEQVERSE School ERP Standalone Silent Desktop Launcher
Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
strPath = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = strPath
WshShell.Run """" & strPath & "\\TEQVERSE_School_ERP.exe""", 0, False
`;
  zip.file('TEQVERSE_School_ERP_Launcher.vbs', vbsLauncher);

  for (const f of ['START_DESKTOP.cmd', 'INSTALL.cmd', 'BUILD_CLIENT.cmd', 'desktop-server.cjs', 'package.json', 'LICENSE.txt']) {
    if (fs.existsSync(f)) {
      zip.file(f, fs.readFileSync(f, 'utf-8'));
    }
  }

  zip.file('TEQVERSE_ERP_Installer.nsi', nsiScriptContent);

  if (fs.existsSync('electron')) {
    for (const f of fs.readdirSync('electron')) {
      zip.file(`electron/${f}`, fs.readFileSync(path.join('electron', f)));
    }
  }

  function addDirToZip(dirPath, zipPrefix) {
    if (!fs.existsSync(dirPath)) return;
    for (const item of fs.readdirSync(dirPath)) {
      if (item === 'downloads') continue;
      const fullPath = path.join(dirPath, item);
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        addDirToZip(fullPath, `${zipPrefix}/${item}`);
      } else {
        zip.file(`${zipPrefix}/${item}`, fs.readFileSync(fullPath));
      }
    }
  }

  addDirToZip('public', 'public');
  addDirToZip('dist', 'dist');

  const zipPath = path.join(outDir, 'TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip');
  const zipBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });
  fs.writeFileSync(zipPath, zipBuffer);

  // Also sync into dist/downloads if dist exists
  const distDownloads = path.join(rootDir, 'dist', 'downloads');
  if (fs.existsSync(path.join(rootDir, 'dist'))) {
    fs.mkdirSync(distDownloads, { recursive: true });
    fs.copyFileSync(setupExePath, path.join(distDownloads, 'TEQVERSE_School_ERP_Setup.exe'));
    fs.copyFileSync(zipPath, path.join(distDownloads, 'TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip'));
  }

  fs.rmSync(workDir, { recursive: true, force: true });

  const setupSize = fs.statSync(setupExePath).size;
  const setupSha256 = crypto.createHash('sha256').update(fs.readFileSync(setupExePath)).digest('hex');
  const zipSize = zipBuffer.length;
  const zipSha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');

  console.log('[4/4] Windows Artifacts Verification Summary:');
  console.log(`  - Native Host & Embedded HTTP Server (TEQVERSE_School_ERP.exe): ${peExeBuffer.length} bytes (MinGW-w64 PE32+ x86-64 GUI + WinSock2)`);
  console.log(`  - NSIS Setup Installer (TEQVERSE_School_ERP_Setup.exe): ${setupSize} bytes (${(setupSize / (1024 * 1024)).toFixed(2)} MB) | SHA-256: ${setupSha256}`);
  console.log(`  - Portable Windows ZIP (TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip): ${zipSize} bytes (${(zipSize / (1024 * 1024)).toFixed(2)} MB) | SHA-256: ${zipSha256}`);
  console.log('================================================================');
}

packageWindowsRelease().catch(err => {
  console.error('[Windows Packager Error]:', err);
  process.exit(1);
});
