#ifndef WIN32_LEAN_AND_MEAN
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
        snprintf(dirPath, sizeof(dirPath), "%s\\TEQVERSE", appData);
        CreateDirectoryA(dirPath, NULL);
        snprintf(outBuf, maxLen, "%s\\local-erp-db.json", dirPath);
    } else {
        CreateDirectoryA("data", NULL);
        snprintf(outBuf, maxLen, "data\\local-erp-db.json");
    }
}

static void send_json_response(SOCKET client, int status, const char *statusText, const char *jsonBody) {
    char header[512];
    int bodyLen = (int)strlen(jsonBody);
    int hdrLen = snprintf(
        header, sizeof(header),
        "HTTP/1.1 %d %s\r\n"
        "Content-Type: application/json; charset=utf-8\r\n"
        "Access-Control-Allow-Origin: *\r\n"
        "Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\r\n"
        "Access-Control-Allow-Headers: Content-Type, Authorization, X-Institution-Id\r\n"
        "Content-Length: %d\r\n"
        "Connection: close\r\n\r\n",
        status, statusText, bodyLen
    );
    send(client, header, hdrLen, 0);
    if (bodyLen > 0) {
        send(client, jsonBody, bodyLen, 0);
    }
}

static void serve_static_file(SOCKET client, const char *relPath) {
    char fullPath[MAX_PATH];
    snprintf(fullPath, sizeof(fullPath), "dist\\%s", relPath);
    for (char *p = fullPath; *p; ++p) {
        if (*p == '/') *p = '\\';
    }

    if (!file_exists(fullPath)) {
        snprintf(fullPath, sizeof(fullPath), "public\\%s", relPath);
        for (char *p = fullPath; *p; ++p) {
            if (*p == '/') *p = '\\';
        }
    }

    if (!file_exists(fullPath)) {
        snprintf(fullPath, sizeof(fullPath), "dist\\index.html");
    }

    FILE *fp = fopen(fullPath, "rb");
    if (!fp) {
        const char *notFound = "{\"error\":\"Asset not found\"}";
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
        "HTTP/1.1 200 OK\r\n"
        "Content-Type: %s\r\n"
        "Content-Length: %ld\r\n"
        "Cache-Control: no-cache\r\n"
        "Connection: close\r\n\r\n",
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
    reqBuf[received] = '\0';

    char method[16] = {0};
    char uri[512] = {0};
    sscanf(reqBuf, "%15s %511s", method, uri);

    char *qmark = strchr(uri, '?');
    if (qmark) *qmark = '\0';

    if (_stricmp(method, "OPTIONS") == 0) {
        send_json_response(client, 200, "OK", "{}");
        free(reqBuf);
        closesocket(client);
        return;
    }

    if (strcmp(uri, "/api/health") == 0) {
        send_json_response(
            client, 200, "OK",
            "{\"status\":\"healthy\",\"mode\":\"Win32-Native-Embedded-Server\",\"offlineReady\":true,\"cloudUrl\":\"https://school-management-software-bice.vercel.app\"}"
        );
    } else if (strcmp(uri, "/api/sync/status") == 0) {
        send_json_response(
            client, 200, "OK",
            "{\"online\":true,\"mode\":\"local-first\",\"cloudTarget\":\"https://school-management-software-bice.vercel.app\"}"
        );
    } else if (strcmp(uri, "/api/vpn/status") == 0) {
        send_json_response(
            client, 200, "OK",
            "{\"status\":\"STANDBY\",\"tunnel\":\"WireGuard-Campus-Mesh\",\"localIp\":\"10.8.0.2\"}"
        );
    } else if (strcmp(uri, "/api/local/state") == 0) {
        char dbPath[MAX_PATH];
        get_local_db_path(dbPath, sizeof(dbPath));
        if (_stricmp(method, "POST") == 0) {
            char *body = strstr(reqBuf, "\r\n\r\n");
            if (body) {
                body += 4;
                FILE *fp = fopen(dbPath, "wb");
                if (fp) {
                    fwrite(body, 1, strlen(body), fp);
                    fclose(fp);
                }
            }
            send_json_response(client, 200, "OK", "{\"success\":true}");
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
                    json[r] = '\0';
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
        if (rel[0] == '\0' || strstr(rel, "..") != NULL) {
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

    char *lastSlash = strrchr(exePath, '\\');
    if (lastSlash != NULL) {
        *lastSlash = '\0';
        SetCurrentDirectoryA(exePath);
    }

    /* 1. If local Electron runtime exists in node_modules, launch it directly */
    if (file_exists("node_modules\\electron\\dist\\electron.exe")) {
        STARTUPINFOA si;
        PROCESS_INFORMATION pi;
        ZeroMemory(&si, sizeof(si));
        si.cb = sizeof(si);
        ZeroMemory(&pi, sizeof(pi));
        char cmdLine[] = "\"node_modules\\electron\\dist\\electron.exe\" .";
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
