"use client";

import { useMutation } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle,
  Database,
  Download,
  FileText,
  Upload,
  X,
} from "lucide-react";
import { useRef,useState } from "react";

import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { api, ApiError, errorMessage } from "@/lib/api/client";
import * as dataApi from "@/lib/profile/data/contract";
import type { ImportResult } from "@/lib/profile/data/types";

type ExportFormat = "json" | "csv";
type ImportStatus = "idle" | "uploading" | "success" | "error";

export function DataExportImport() {
  const [exportLoading, setExportLoading] = useState(false);
  const [importStatus, setImportStatus] = useState<ImportStatus>("idle");
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const exportMutation = useMutation({
    mutationFn: (format: ExportFormat) =>
      api(dataApi.exportUserData, { query: { format } }),
    onSuccess: ({ data, filename, mimetype }) => {
      let blob: Blob;

      if (mimetype.includes("json") || mimetype.includes("text")) {
        blob = new Blob([data], { type: mimetype });
      } else {
        // Read base64 encoded string as a byte array
        const byteCharacters = atob(data);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        blob = new Blob([byteArray], { type: mimetype });
      }

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    },
    onError: (error: unknown) => {
      console.error("Export failed:", error);
      alert(errorMessage(error, "Failed to export data"));
    },
    onSettled: () => setExportLoading(false),
  });

  const handleExport = async (format: ExportFormat) => {
    setExportLoading(true);
    try {
      await exportMutation.mutateAsync(format);
    } catch {
      // Error surfaced via onError alert; swallow to avoid unhandled rejection
    }
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // Validate that it's a JSON file
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (extension !== "json") {
        alert("Only JSON files are supported for import.");
        return;
      }

      setSelectedFile(file);
      setImportResult(null);
      setImportStatus("idle");
    }
  };

  const importMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("format", "json");
      // A multipart upload, which api() does not send.
      // eslint-disable-next-line no-restricted-globals
      const response = await fetch("/api/profile/import", {
        method: "POST",
        body: formData,
      });
      const result = await response.json();
      // An ApiError, so a 401 here also reaches AuthProvider's session check.
      if (!response.ok)
        throw new ApiError(
          result.code ?? "invalidResponse",
          response.status,
          result.error || "Failed to import data",
        );
      return result as ImportResult;
    },
    onSuccess: (result) => {
      setImportResult(result);
      setImportStatus("success");
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    onError: (error: unknown) => {
      console.error("Import failed:", error);
      setImportResult({
        success: false,
        imported: {
          lists: 0,
          listItems: 0,
          contentStatus: 0,
          episodeStatus: 0,
          tvShowSchedules: 0,
        },
        errors: [
          errorMessage(error, "Failed to import data"),
        ],
      });
      setImportStatus("error");
    },
  });

  const handleImport = async () => {
    if (!selectedFile) return;
    setImportStatus("uploading");
    setImportResult(null);
    try {
      await importMutation.mutateAsync(selectedFile);
    } catch {
      // Error handled via onError; swallow to avoid unhandled rejection
    }
  };

  const clearImportResult = () => {
    setImportResult(null);
    setImportStatus("idle");
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-gray-400">
          Export your lists and data for backup, or import data from a previous
          export.
        </p>
      </div>

      {/* Export Section */}
      <Card variant="outline">
        <CardContent>
          <div className="flex items-start gap-4">
            <div className="hidden p-3 sm:block bg-green-500/20 rounded-lg">
              <Download className="h-6 w-6 text-green-400" />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-lg font-medium text-gray-100 mb-2">
                Export Data
              </h4>
              <p className="text-sm text-gray-400 mb-4">
                Download all your data in JSON format or as a ZIP file
                containing CSV files for backup or migration.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button
                  onClick={() => handleExport("json")}
                  disabled={exportLoading}
                  loading={exportLoading}
                >
                  <Database className="h-4 w-4 mr-2" />
                  Export as JSON
                </Button>
                <Button
                  variant="outline"
                  className="h-auto min-h-10 whitespace-normal"
                  onClick={() => handleExport("csv")}
                  disabled={exportLoading}
                  loading={exportLoading}
                >
                  <FileText className="h-4 w-4 mr-2" />
                  Export as ZIP (CSV files)
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Import Section */}
      <Card variant="outline">
        <CardContent>
          <div className="flex items-start gap-4">
            <div className="hidden p-3 sm:block bg-blue-500/20 rounded-lg">
              <Upload className="h-6 w-6 text-blue-400" />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-lg font-medium text-gray-100 mb-2">
                Import Data
              </h4>
              <p className="text-sm text-gray-400 mb-4">
                Upload a previously exported JSON file to restore your lists,
                content status, and episode watch history.
              </p>

              <div className="space-y-4">
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json"
                    onChange={handleFileSelect}
                    className="hidden"
                    id="import-file"
                  />
                  <label
                    htmlFor="import-file"
                    className="inline-flex items-center px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-gray-100 hover:bg-gray-700 cursor-pointer transition-colors"
                  >
                    <Upload className="h-4 w-4 mr-2" />
                    Choose File
                  </label>
                  {selectedFile && (
                    <span className="ml-3 text-sm text-gray-300">
                      {selectedFile.name}
                    </span>
                  )}
                </div>

                {selectedFile && (
                  <div className="space-y-3">
                    <Button
                      onClick={handleImport}
                      disabled={importStatus === "uploading"}
                    >
                      {importStatus === "uploading" ? (
                        <LoadingSpinner size="sm" className="mr-2" />
                      ) : (
                        <Upload className="h-4 w-4 mr-2" />
                      )}
                      Import Data
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Import Results */}
      {importResult && (
        <Card variant="entertainment">
          <CardContent className="p-6">
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-3">
                {importStatus === "success" ? (
                  <CheckCircle className="h-5 w-5 text-green-400 mt-0.5" />
                ) : (
                  <AlertCircle className="h-5 w-5 text-red-400 mt-0.5" />
                )}
                <div>
                  <h4
                    className={`font-medium mb-2 ${
                      importStatus === "success"
                        ? "text-green-400"
                        : "text-red-400"
                    }`}
                  >
                    {importStatus === "success"
                      ? "Import Completed"
                      : "Import Failed"}
                  </h4>

                  {importResult.success && (
                    <div className="text-sm text-gray-300 mb-2 space-y-1">
                      <p>Successfully imported:</p>
                      <ul className="ml-4 space-y-1">
                        <li>• {importResult.imported.lists} list(s)</li>
                        <li>
                          • {importResult.imported.contentStatus} content status
                          entries
                        </li>
                        <li>
                          • {importResult.imported.episodeStatus} episode watch
                          entries
                        </li>
                      </ul>
                    </div>
                  )}

                  {importResult.errors.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-sm text-gray-400">
                        Issues encountered:
                      </p>
                      <ul className="text-sm text-gray-300 space-y-1">
                        {importResult.errors.slice(0, 5).map((error, index) => (
                          <li key={index} className="text-red-400">
                            • {error}
                          </li>
                        ))}
                        {importResult.errors.length > 5 && (
                          <li className="text-gray-400">
                            ... and {importResult.errors.length - 5} more
                          </li>
                        )}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Dismiss"
                onClick={clearImportResult}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Information */}
      <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-lg p-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-yellow-400 mt-0.5" />
          <div>
            <h4 className="font-medium text-yellow-400 mb-1">
              Important Notes
            </h4>
            <ul className="text-sm text-gray-300 space-y-1">
              <li>
                • Importing data will add to your existing data, not replace it
              </li>
              <li>
                • Duplicate items may be created if you import the same data
                multiple times
              </li>
              <li>• Large files may take some time to process</li>
              <li>
                • Only JSON files exported from WatchThis are supported for
                import
              </li>
              <li>
                • CSV exports are provided as ZIP files containing separate CSV
                files for different data types
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
