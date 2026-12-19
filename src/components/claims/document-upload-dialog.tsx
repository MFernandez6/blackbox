"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { DocType, PolicyLine } from "@prisma/client";
import { DOC_TYPE_LABELS, POLICY_LINE_LABELS } from "@/lib/claims/labels";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ErrorBanner } from "@/components/ui/error-banner";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ALLOWED_UPLOAD_ACCEPT } from "@/lib/security/file-signature";

type Props = {
  claimId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Prefill doc type (e.g. POLICY for certified copy upload) */
  defaultDocType?: DocType;
  /** Show optional product-line hint when uploading policies */
  showPolicyLineHint?: boolean;
};

export function DocumentUploadDialog({
  claimId,
  open,
  onOpenChange,
  defaultDocType,
  showPolicyLineHint = false,
}: Props) {
  const router = useRouter();
  const [docType, setDocType] = useState<DocType | "">("");
  const [policyLine, setPolicyLine] = useState<PolicyLine | "AUTO">("AUTO");
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState("");

  useEffect(() => {
    if (open) {
      setDocType(defaultDocType ?? "");
      setPolicyLine("AUTO");
      setFiles([]);
      setError("");
      setProgress("");
    }
  }, [open, defaultDocType]);

  function takeFiles(list: FileList | null) {
    const next = list ? Array.from(list) : [];
    setFiles(next);
    if (!docType && next.length > 0 && next.every((item) => item.type.startsWith("image/"))) {
      setDocType("PHOTO");
    }
  }

  async function readError(res: Response): Promise<string> {
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) return data.error;
    } catch {
      // The host returns a plain 413 before the upload route runs.
    }
    if (res.status === 413) {
      return "That file is too large to send through the app. Try again.";
    }
    return res.ok
      ? "Upload completed but response was unreadable."
      : `Upload failed (${res.status}).`;
  }

  async function uploadOne(file: File, type: DocType): Promise<string | null> {
    const policyLineValue =
      type === "POLICY" && showPolicyLineHint && policyLine !== "AUTO" ? policyLine : "";

    const prepared = await fetch("/api/upload/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        claimId,
        fileName: file.name,
        fileSize: file.size,
        docType: type,
      }),
    });
    if (!prepared.ok) return readError(prepared);
    const slot = (await prepared.json()) as {
      mode?: string;
      objectPath?: string;
      uploadUrl?: string;
      error?: string;
    };

    if (slot.mode === "direct" && slot.uploadUrl && slot.objectPath) {
      const stored = await fetch(slot.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!stored.ok) {
        return `Upload failed (${stored.status}).`;
      }
      const done = await fetch("/api/upload/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claimId,
          objectPath: slot.objectPath,
          fileName: file.name,
          docType: type,
          policyLine: policyLineValue,
        }),
      });
      if (!done.ok) return readError(done);
      return null;
    }

    const form = new FormData();
    form.append("file", file);
    form.append("claimId", claimId);
    form.append("docType", type);
    if (policyLineValue) form.append("policyLine", policyLineValue);
    const res = await fetch("/api/upload", { method: "POST", body: form });
    if (!res.ok) return readError(res);
    return null;
  }

  async function upload() {
    setError("");
    if (files.length === 0) {
      setError("Select a file.");
      return;
    }
    if (!docType) {
      setError("Select a document type before upload completes.");
      return;
    }

    setUploading(true);
    try {
      for (let i = 0; i < files.length; i++) {
        setProgress(files.length > 1 ? `Lodging ${i + 1} of ${files.length}…` : "");
        const failure = await uploadOne(files[i], docType);
        if (failure) {
          setError(
            files.length > 1
              ? `${files[i].name}: ${failure}${i > 0 ? ` ${i} file${i === 1 ? "" : "s"} already lodged.` : ""}`
              : failure
          );
          router.refresh();
          return;
        }
      }

      toast.success(
        docType === "POLICY"
          ? files.length > 1
            ? `${files.length} policies lodged — run Parse Policy to extract coverage`
            : "Policy lodged — run Parse Policy to extract coverage"
          : files.length > 1
            ? `${files.length} files lodged in vault`
            : "Document lodged in vault"
      );
      setFiles([]);
      setDocType("");
      onOpenChange(false);
      router.refresh();
    } catch {
      setError("Network error. Upload not recorded.");
    } finally {
      setUploading(false);
      setProgress("");
    }
  }

  const showLine =
    showPolicyLineHint && (docType === "POLICY" || defaultDocType === "POLICY");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <p className="eyebrow">File Integrity</p>
          <DialogTitle>Upload Document</DialogTitle>
        </DialogHeader>

        {error ? (
          <ErrorBanner message={error} onDismiss={() => setError("")} />
        ) : null}

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Document Type</Label>
            <Select
              value={docType}
              onValueChange={(v) => setDocType(v as DocType)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(DOC_TYPE_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {showLine ? (
            <div className="space-y-2">
              <Label>Product line (optional hint)</Label>
              <Select
                value={policyLine}
                onValueChange={(v) =>
                  setPolicyLine(v as PolicyLine | "AUTO")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="AUTO">Auto-detect on parse</SelectItem>
                  {Object.entries(POLICY_LINE_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div
            className={`border border-dashed px-4 py-10 text-center transition-colors ${
              dragging
                ? "border-brand-gold bg-secondary"
                : "border-brand-white/10"
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              takeFiles(e.dataTransfer.files);
            }}
          >
            <p className="eyebrow mb-2">Drop files</p>
            <p className="text-sm text-brand-slate">
              {files.length === 0
                ? "Or select from disk. You can choose more than one photo."
                : files.length === 1
                  ? files[0].name
                  : `${files.length} files selected`}
            </p>
            {files.length > 1 ? (
              <ul className="mt-2 space-y-1 text-left text-xs text-brand-slate">
                {files.map((item) => (
                  <li key={`${item.name}-${item.size}-${item.lastModified}`}>{item.name}</li>
                ))}
              </ul>
            ) : null}
            <input
              type="file"
              multiple
              accept={ALLOWED_UPLOAD_ACCEPT}
              className="mt-4 block w-full text-sm text-brand-slate file:mr-4 file:border file:border-brand-white/10 file:bg-brand-navy file:px-3 file:py-1.5 file:font-sans file:text-[10px] file:uppercase file:tracking-[0.12em] file:text-brand-white"
              onChange={(e) => takeFiles(e.target.files)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={upload} disabled={uploading}>
            {uploading ? progress || "Lodging…" : files.length > 1 ? `Lodge ${files.length} files` : "Lodge Document"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
