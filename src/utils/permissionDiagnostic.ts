/**
 * Diagnostic utility for logging and formatting permission-related errors 
 * from Capacitor native bridges.
 */

export interface DiagnosticError {
  plugin: string;
  method: string;
  message: string;
  stack?: string;
  raw?: any;
}

export const logPermissionError = (plugin: string, method: string, error: any): DiagnosticError => {
  const diag: DiagnosticError = {
    plugin,
    method,
    message: error?.message || String(error),
    stack: error?.stack,
    raw: error
  };

  console.error(`[PermissionDiagnostic] ${plugin}.${method} failed:`, diag);
  return diag;
};

export const formatPermissionErrorMessage = (diag: DiagnosticError, context: string): string => {
  return `${context}: ${diag.message} (Plugin: ${diag.plugin}, Method: ${diag.method})`;
};
