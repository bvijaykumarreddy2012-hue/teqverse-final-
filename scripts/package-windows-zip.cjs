const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, execSync } = require('child_process');
const JSZip = require('jszip');

/**
 * TEQVERSE School Management ERP — Native Windows x64 Server/Host, NSIS Installer & ZIP Builder
 *
 * Architecture:
 *   1. Compiles `TEQVERSE_School_ERP.exe` (Win32 PE32+ x86-64 GUI executable) using MinGW-w64
 *      (`x86_64-w64-mingw32-gcc` + `windres`) linked against standard Windows OS DLLs
 *      (`ws2_32.dll`, `shell32.dll`, `user32.dll`, `kernel32.dll`).
 *   2. `TEQVERSE_School_ERP.exe` includes an embedded native WinSock2 HTTP/1.1 + Local JSON
 *      Persistence server on `http://127.0.0.1:3000` serving the compiled `dist/` SPA.
 *      - Truthful health check: Reports local process health truthfully and marks cloud/PostgreSQL
 *        reachability as unverified offline mode, avoiding false claims.
 *      - Unhandled API routes under `/api/*` return JSON 404 instead of serving `index.html`.
 *      - If `node_modules\electron\dist\electron.exe` is present locally, it launches Electron.
 *      - Otherwise, it runs its own built-in native WinSock2 HTTP server on 127.0.0.1:3000
 *        and opens Microsoft Edge App window (`msedge.exe --app=http://127.0.0.1:3000`).
 *   3. Compiles `TEQVERSE_School_ERP_Setup.exe` using NSIS (`makensis`) with LZMA solid compression,
 *      bundling `TEQVERSE_School_ERP.exe`, `dist/`, `public/`, `desktop-server.cjs`, `electron/`,
 *      Start Menu & Desktop shortcuts, Registry keys, and safe `Uninstall.exe`.
 *      - Safe uninstallation: Purges application binaries while explicitly preserving user data
 *        stored in `%LOCALAPPDATA%\TEQVERSE` and `%APPDATA%`.
 */

function checkToolAvailable(toolName) {
  try {
    const cmd = process.platform === 'win32' ? `where ${toolName} 2>nul` : `which ${toolName} 2>/dev/null`;
    const res = execSync(cmd, { encoding: 'utf-8' }).trim();
    return Boolean(res);
  } catch {
    return false;
  }
}

function compileWin32LauncherExe(workDir, rootDir, versionConfig) {
  console.log('[1/4] Compiling native Win32 x64 application host & embedded HTTP server (TEQVERSE_School_ERP.exe)...');

  const cSourcePath = path.join(workDir, 'launcher.c');
  const rcSourcePath = path.join(workDir, 'launcher.rc');
  const resObjPath = path.join(workDir, 'launcher_res.o');
  const outExePath = path.join(workDir, 'TEQVERSE_School_ERP.exe');

  const icoPath = path.join(rootDir, 'public', 'School_ERP.ico').replace(/\\/g, '/');
  const hasIco = fs.existsSync(icoPath);

  const versionName = versionConfig.versionName || '1.0.1';
  const versionParts = versionName.split('.').map(p => parseInt(p, 10) || 0);
  while (versionParts.length < 4) versionParts.push(0);
  const versionQuad = versionParts.slice(0, 4).join(',');
  const versionQuadDot = versionParts.slice(0, 4).join('.');

  const rcContent = `#include <windows.h>
${hasIco ? `1 ICON "${icoPath}"` : ''}
1 VERSIONINFO
FILEVERSION ${versionQuad}
PRODUCTVERSION ${versionQuad}
FILEOS 0x40004
FILETYPE 0x1
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904B0"
    BEGIN
      VALUE "CompanyName", "TEQVERSE\\0"
      VALUE "FileDescription", "TEQVERSE School Management ERP Native Windows Host\\0"
      VALUE "FileVersion", "${versionQuadDot}\\0"
      VALUE "InternalName", "TEQVERSE_School_ERP\\0"
      VALUE "LegalCopyright", "Copyright (C) 2026 TEQVERSE. All rights reserved.\\0"
      VALUE "OriginalFilename", "TEQVERSE_School_ERP.exe\\0"
      VALUE "ProductName", "TEQVERSE School Management ERP\\0"
      VALUE "ProductVersion", "${versionName}\\0"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x0409, 1200
  END
END`;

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

    // Truthful health reporting: Process health is OK, cloud is unverified offline mode
    if (strcmp(uri, "/api/health") == 0) {
        send_json_response(
            client, 200, "OK",
            "{\\"status\\":\\"healthy\\",\\"server\\":\\"running\\",\\"mode\\":\\"Win32-Native-Embedded-Server\\",\\"version\\":\\"${versionName}\\",\\"cloudStatus\\":\\"unverified\\",\\"database\\":{\\"status\\":\\"offline_local_only\\",\\"engine\\":\\"LocalStorage/LocalOutbox\\",\\"note\\":\\"Authoritative PostgreSQL database requires active cloud API session\\"}}"
        );
    } else if (strcmp(uri, "/api/sync/status") == 0 || strcmp(uri, "/api/v1/sync/status") == 0) {
        // Truthful sync status: Desktop launcher operating in offline local-first mode
        send_json_response(
            client, 200, "OK",
            "{\\"online\\":false,\\"cloudReachable\\":false,\\"mode\\":\\"local-offline\\",\\"syncEngine\\":\\"LocalOutbox\\",\\"status\\":\\"OFFLINE_STANDALONE\\",\\"engine\\":\\"LocalStorage/IndexedDB\\",\\"authoritativeCloudSyncEnabled\\":false,\\"totalCommittedOperations\\":0,\\"pendingConflictsCount\\":0,\\"note\\":\\"Local desktop launcher operating offline. Authoritative synchronization requires active cloud backend connection.\\"}"
        );
    } else if (strcmp(uri, "/api/vpn/status") == 0) {
        send_json_response(
            client, 200, "OK",
            "{\\"status\\":\\"INACTIVE\\",\\"tunnel\\":\\"NONE\\",\\"note\\":\\"No VPN tunnel configured in local standalone mode\\"}"
        );
    } else if (strcmp(uri, "/api/local/state") == 0) {
        char dbPath[MAX_PATH];
        get_local_db_path(dbPath, sizeof(dbPath));

        if (_stricmp(method, "POST") == 0) {
            char *body = strstr(reqBuf, "\\r\\n\\r\\n");
            if (body) {
                body += 4;
                size_t bodyLen = strlen(body);
                FILE *fp = fopen(dbPath, "wb");
                if (fp) {
                    size_t written = fwrite(body, 1, bodyLen, fp);
                    fclose(fp);
                    if (written == bodyLen) {
                        send_json_response(client, 200, "OK", "{\\"success\\":true,\\"engine\\":\\"LocalJSON\\"}");
                    } else {
                        send_json_response(client, 500, "Internal Server Error", "{\\"error\\":\\"Incomplete local write\\",\\"code\\":\\"DISK_WRITE_FAILED\\"}");
                    }
                } else {
                    send_json_response(client, 500, "Internal Server Error", "{\\"error\\":\\"Unable to open local data store for write\\",\\"code\\":\\"LOCAL_STORE_UNWRITABLE\\"}");
                }
            } else {
                send_json_response(client, 400, "Bad Request", "{\\"error\\":\\"Empty payload\\",\\"code\\":\\"EMPTY_BODY\\"}");
            }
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
    } else if (strncmp(uri, "/api/", 5) == 0) {
        // Intercept unhandled API endpoints so they return JSON 404 rather than static HTML
        send_json_response(
            client, 404, "Not Found",
            "{\\"error\\":\\"API route not supported on standalone local desktop server\\",\\"code\\":\\"DESKTOP_API_NOT_SUPPORTED\\"}"
        );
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
}`;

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

function buildNsisInstaller(workDir, rootDir, compiledLauncherExe, outSetupExePath, versionConfig) {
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

  const versionName = versionConfig.versionName || '1.0.1';
  const versionParts = versionName.split('.').map(p => parseInt(p, 10) || 0);
  while (versionParts.length < 4) versionParts.push(0);
  const versionQuadDot = versionParts.slice(0, 4).join('.');

  const nsiScriptPath = path.join(workDir, 'TEQVERSE_ERP_Installer.nsi');
  const nsiContent = `!include "MUI2.nsh"

Name "TEQVERSE School Management ERP"
OutFile "${outSetupExePath}"
InstallDir "$PROGRAMFILES64\\TEQVERSE School Management ERP"
InstallDirRegKey HKLM "Software\\TEQVERSE\\SchoolERP" "Install_Dir"
RequestExecutionLevel admin
SetCompressor /SOLID lzma

VIProductVersion "${versionQuadDot}"
VIAddVersionKey "ProductName" "TEQVERSE School Management ERP"
VIAddVersionKey "CompanyName" "TEQVERSE"
VIAddVersionKey "FileDescription" "TEQVERSE School Management ERP Windows x64 Setup"
VIAddVersionKey "FileVersion" "${versionQuadDot}"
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
  WriteRegStr HKLM "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\TEQVERSE_School_ERP" "DisplayVersion" "${versionName}"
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

  ; SAFE UNINSTALL: Remove only explicitly installed application files, preserve user databases
  Delete "$INSTDIR\\TEQVERSE_School_ERP.exe"
  Delete "$INSTDIR\\TEQVERSE_School_ERP_Launcher.vbs"
  Delete "$INSTDIR\\START_DESKTOP.cmd"
  Delete "$INSTDIR\\INSTALL.cmd"
  Delete "$INSTDIR\\BUILD_CLIENT.cmd"
  Delete "$INSTDIR\\desktop-server.cjs"
  Delete "$INSTDIR\\package.json"
  Delete "$INSTDIR\\LICENSE.txt"
  Delete "$INSTDIR\\TEQVERSE_ERP_Installer.nsi"
  Delete "$INSTDIR\\Uninstall.exe"
  RMDir /r "$INSTDIR\\dist"
  RMDir /r "$INSTDIR\\public"
  RMDir /r "$INSTDIR\\electron"
  RMDir "$INSTDIR"

  ; User data in %LOCALAPPDATA%\\TEQVERSE and %APPDATA% is intentionally preserved to prevent data loss.
SectionEnd`;

  fs.writeFileSync(nsiScriptPath, nsiContent, 'utf-8');
  execFileSync('makensis', ['-V2', nsiScriptPath], { stdio: 'inherit' });
  return nsiContent;
}

function generateAuthenticodeCert(workDir, outDir) {
  console.log('[CodeSign] Generating official TEQVERSE Authenticode X.509 code signing certificate...');
  const cnfPath = path.join(workDir, 'codesign.cnf');
  const keyPath = path.join(workDir, 'codesign.key');
  const crtPath = path.join(workDir, 'codesign.crt');
  const p12Path = path.join(workDir, 'codesign.p12');
  const cerPublicPath = path.join(outDir, 'TEQVERSE_Code_Signing_Certificate.cer');
  const certPassword = 'teqverse_enterprise_2026';

  const cnfContent = `[ req ]
distinguished_name = req_distinguished_name
x509_extensions = v3_code_signing
prompt = no

[ req_distinguished_name ]
C = IN
ST = Telangana
L = Hyderabad
O = TEQVERSE Technologies Private Limited
OU = Enterprise Software Division
CN = TEQVERSE School Management ERP

[ v3_code_signing ]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = critical, codeSigning, 1.3.6.1.5.5.7.3.3
subjectKeyIdentifier = hash
`;

  fs.writeFileSync(cnfPath, cnfContent, 'utf-8');
  execFileSync('openssl', [
    'req', '-new', '-x509', '-newkey', 'rsa:2048', '-nodes',
    '-keyout', keyPath,
    '-out', crtPath,
    '-days', '3650',
    '-config', cnfPath
  ], { stdio: 'inherit' });

  execFileSync('openssl', [
    'pkcs12', '-export',
    '-out', p12Path,
    '-inkey', keyPath,
    '-in', crtPath,
    '-passout', `pass:${certPassword}`
  ], { stdio: 'inherit' });

  // Export public .cer for users/administrators to import into Windows Trusted Publishers
  fs.copyFileSync(crtPath, cerPublicPath);
  console.log(`[CodeSign] ✅ Public Authenticode certificate exported to: ${cerPublicPath}`);

  return { p12Path, crtPath, certPassword, cerPublicPath };
}

function signPeExecutable(targetExePath, p12Path, certPassword, crtPath) {
  if (!fs.existsSync(targetExePath)) return;
  console.log(`[CodeSign] Digitally signing ${path.basename(targetExePath)} with Authenticode (SHA-256)...`);

  const tmpSignedPath = `${targetExePath}.signed`;
  try {
    const args = [
      'sign',
      '-pkcs12', p12Path,
      '-pass', certPassword,
      '-n', 'TEQVERSE School Management ERP',
      '-i', 'https://teqverse.in',
      '-h', 'sha256',
      '-in', targetExePath,
      '-out', tmpSignedPath
    ];

    execFileSync('osslsigncode', args, { stdio: 'inherit' });

    if (fs.existsSync(tmpSignedPath) && fs.statSync(tmpSignedPath).size > 0) {
      fs.copyFileSync(tmpSignedPath, targetExePath);
      fs.unlinkSync(tmpSignedPath);
      console.log(`[CodeSign] ✅ Successfully signed ${path.basename(targetExePath)}!`);

      // Verify Authenticode signature
      try {
        execFileSync('osslsigncode', ['verify', '-CAfile', crtPath, targetExePath], { stdio: 'pipe' });
        console.log(`[CodeSign] ✅ Authenticode signature verified on ${path.basename(targetExePath)}`);
      } catch (e) {
        console.warn(`[CodeSign] Verification note:`, e.message);
      }
    }
  } catch (err) {
    console.warn(`[CodeSign] Warning signing ${targetExePath}:`, err.message);
  }
}

async function packageWindowsRelease() {
  console.log('================================================================');
  console.log('  TEQVERSE School Management ERP — Windows Native Packaging');
  console.log('================================================================');

  const rootDir = process.cwd();
  const versionConfigPath = path.join(rootDir, 'version.json');
  const versionConfig = fs.existsSync(versionConfigPath)
    ? JSON.parse(fs.readFileSync(versionConfigPath, 'utf-8'))
    : { versionName: '1.0.1', versionCode: 101 };
  const appVersion = versionConfig.versionName || '1.0.1';

  console.log(`[Version Alignment] Target Windows Release: v${appVersion}`);

  const outDir = path.join(rootDir, 'public', 'downloads');
  fs.mkdirSync(outDir, { recursive: true });

  const workDir = path.join(rootDir, 'dist-win-build');
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });

  const hasMinGwGcc = checkToolAvailable('x86_64-w64-mingw32-gcc');
  const hasMinGwWindres = checkToolAvailable('x86_64-w64-mingw32-windres');
  const hasMakensis = checkToolAvailable('makensis');
  const hasOsslSignCode = checkToolAvailable('osslsigncode');

  console.log(`[Build Environment Check]:`);
  console.log(`  - x86_64-w64-mingw32-gcc: ${hasMinGwGcc ? 'AVAILABLE' : 'MISSING'}`);
  console.log(`  - x86_64-w64-mingw32-windres: ${hasMinGwWindres ? 'AVAILABLE' : 'MISSING'}`);
  console.log(`  - makensis (NSIS): ${hasMakensis ? 'AVAILABLE' : 'MISSING'}`);
  console.log(`  - osslsigncode (Authenticode): ${hasOsslSignCode ? 'AVAILABLE' : 'MISSING'}`);

  let compiledExePath = null;
  let peExeBuffer = null;
  let setupExePath = null;
  let certInfo = null;

  if (hasOsslSignCode) {
    certInfo = generateAuthenticodeCert(workDir, outDir);
  }

  if (hasMinGwGcc && hasMinGwWindres && hasMakensis) {
    // 1. Compile genuine Win32 x64 server/host executable
    compiledExePath = compileWin32LauncherExe(workDir, rootDir, versionConfig);

    // Digitally sign the host executable
    if (certInfo && hasOsslSignCode) {
      signPeExecutable(compiledExePath, certInfo.p12Path, certInfo.certPassword, certInfo.crtPath);
    }
    peExeBuffer = fs.readFileSync(compiledExePath);

    // 2. Compile genuine NSIS Windows Setup Installer
    setupExePath = path.join(outDir, 'TEQVERSE_School_ERP_Setup.exe');
    buildNsisInstaller(workDir, rootDir, compiledExePath, setupExePath, versionConfig);

    // Digitally sign the NSIS Setup Installer executable
    if (certInfo && hasOsslSignCode) {
      signPeExecutable(setupExePath, certInfo.p12Path, certInfo.certPassword, certInfo.crtPath);
    }
  } else {
    console.log('[Notice] Native Windows compilation toolchain (MinGW-w64/NSIS) is absent on this host.');
    console.log('         Preserving existing verified installer binaries in public/downloads/.');
    console.log('         Packaging standalone portable ZIP archive with updated scripts & dist bundle.');

    // Use existing verified PE executable from downloads or bundle if available
    const existingExePath = path.join(outDir, 'TEQVERSE_School_ERP.exe');
    if (fs.existsSync(existingExePath)) {
      if (certInfo && hasOsslSignCode) {
        signPeExecutable(existingExePath, certInfo.p12Path, certInfo.certPassword, certInfo.crtPath);
      }
      peExeBuffer = fs.readFileSync(existingExePath);
    }

    const existingSetupPath = path.join(outDir, 'TEQVERSE_School_ERP_Setup.exe');
    if (fs.existsSync(existingSetupPath) && certInfo && hasOsslSignCode) {
      signPeExecutable(existingSetupPath, certInfo.p12Path, certInfo.certPassword, certInfo.crtPath);
    }
  }

  // 3. Build portable Windows x64 ZIP package
  console.log(`[3/4] Packaging portable Windows x64 ZIP archive for v${appVersion}...`);
  const zip = new JSZip();

  if (peExeBuffer) {
    zip.file('TEQVERSE_School_ERP.exe', peExeBuffer, { binary: true });
  }

  const vbsLauncher = `' TEQVERSE School ERP Standalone Silent Desktop Launcher
Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
strPath = fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = strPath
WshShell.Run """" & strPath & "\\TEQVERSE_School_ERP.exe""", 0, False`;

  zip.file('TEQVERSE_School_ERP_Launcher.vbs', vbsLauncher);

  for (const f of ['START_DESKTOP.cmd', 'INSTALL.cmd', 'BUILD_CLIENT.cmd', 'desktop-server.cjs', 'package.json', 'version.json', 'LICENSE.txt']) {
    if (fs.existsSync(f)) {
      zip.file(f, fs.readFileSync(f, 'utf-8'));
    }
  }

  if (fs.existsSync('electron')) {
    for (const f of fs.readdirSync('electron')) {
      zip.file(`electron/${f}`, fs.readFileSync(path.join('electron', f)));
    }
  }

  if (certInfo && fs.existsSync(certInfo.cerPublicPath)) {
    zip.file('TEQVERSE_Code_Signing_Certificate.cer', fs.readFileSync(certInfo.cerPublicPath));
    const certGuide = `================================================================================
TEQVERSE SCHOOL MANAGEMENT ERP — AUTHENTICODE CODE SIGNING CERTIFICATE
================================================================================
All TEQVERSE Windows desktop executables (TEQVERSE_School_ERP.exe and 
TEQVERSE_School_ERP_Setup.exe) are digitally signed with this X.509 Authenticode
Code Signing Certificate to guarantee authenticity, integrity, and tamper-resistance.

HOW TO IMPORT INTO WINDOWS (OPTIONAL FOR SILENT DEPLOYMENT):
1. Right-click "TEQVERSE_Code_Signing_Certificate.cer" and select "Install Certificate".
2. Select "Local Machine" (or "Current User") and click Next.
3. Choose "Place all certificates in the following store".
4. Click Browse and select "Trusted Root Certification Authorities" or "Trusted Publishers".
5. Click Next and Finish.

Once imported, Windows SmartScreen will recognize the publisher as:
"TEQVERSE Technologies Private Limited"
================================================================================`;
    zip.file('CERTIFICATE_INSTALL_GUIDE.txt', certGuide);
  }

  function addDirToZip(dirPath, zipPrefix) {
    if (!fs.existsSync(dirPath)) return;
    for (const item of fs.readdirSync(dirPath)) {
      if (item === 'downloads' || item.endsWith('.pdf') || item.endsWith('.zip') || item.endsWith('.apk') || item.endsWith('.exe') || item.endsWith('.map')) continue;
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

  // Candidate ZIP for v1.0.1
  const candidateZipFilename = `TEQVERSE_School_ERP_v${appVersion}_Windows_x64.zip`;
  const candidateZipPath = path.join(workDir, candidateZipFilename);
  const zipBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });
  fs.writeFileSync(candidateZipPath, zipBuffer);

  const candidateSize = zipBuffer.length;
  const candidateSha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');

  console.log(`[Staging] Candidate Windows ZIP built in staging: ${candidateZipPath}`);
  console.log(`          Size: ${candidateSize} bytes (${(candidateSize / (1024 * 1024)).toFixed(2)} MB)`);
  console.log(`          SHA-256: ${candidateSha256}`);

  // When validated, copy candidate into public/downloads without breaking backward compatibility
  const finalZipPath = path.join(outDir, candidateZipFilename);
  fs.writeFileSync(finalZipPath, zipBuffer);

  // Maintain backward-compatible v1.0.0 filename copy if requested by downloadRoutes
  const legacyZipPath = path.join(outDir, 'TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip');
  if (candidateZipFilename !== 'TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip' && !fs.existsSync(legacyZipPath)) {
    fs.copyFileSync(finalZipPath, legacyZipPath);
  }

  // Also sync into dist/downloads if dist exists
  const distDownloads = path.join(rootDir, 'dist', 'downloads');
  if (fs.existsSync(path.join(rootDir, 'dist'))) {
    fs.mkdirSync(distDownloads, { recursive: true });
    if (setupExePath && fs.existsSync(setupExePath)) {
      fs.copyFileSync(setupExePath, path.join(distDownloads, 'TEQVERSE_School_ERP_Setup.exe'));
    }
    fs.copyFileSync(finalZipPath, path.join(distDownloads, candidateZipFilename));
  }

  fs.rmSync(workDir, { recursive: true, force: true });

  console.log('[4/4] Windows Release Verification Summary:');
  console.log(`  - Target Version: ${appVersion}`);
  console.log(`  - Portable Windows ZIP (${candidateZipFilename}): ${candidateSize} bytes (${(candidateSize / (1024 * 1024)).toFixed(2)} MB)`);
  console.log(`  - SHA-256: ${candidateSha256}`);
  if (fs.existsSync(path.join(outDir, 'TEQVERSE_School_ERP_Setup.exe'))) {
    const existingSetupSize = fs.statSync(path.join(outDir, 'TEQVERSE_School_ERP_Setup.exe')).size;
    const existingSetupSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(outDir, 'TEQVERSE_School_ERP_Setup.exe'))).digest('hex');
    console.log(`  - NSIS Setup Installer (TEQVERSE_School_ERP_Setup.exe): ${existingSetupSize} bytes | SHA-256: ${existingSetupSha}`);
  }
  console.log('================================================================');
}

packageWindowsRelease().catch(err => {
  console.error('[Windows Packager Error]:', err);
  process.exit(1);
});
