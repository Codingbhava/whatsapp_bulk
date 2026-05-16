"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, QrCode, RefreshCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import type { Device, DeviceStatus } from "@/lib/types";
import { DeviceStatusBadge } from "@/components/status-badge";

interface Props {
  device: Device | null;
  onOpenChange: (open: boolean) => void;
  onUpdated?: (patch: Partial<Device> & { _id: string }) => void;
}

export function QrDialog({ device, onOpenChange, onUpdated }: Props) {
  const [qr, setQr] = useState<string | null>(null);
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [requesting, setRequesting] = useState(false);

  const open = !!device;

  useEffect(() => {
    if (!device) {
      setQr(null);
      setStatus(null);
      return;
    }
    setQr(device.qr ?? null);
    setStatus(device.status);

    const socket = getSocket();
    socket.emit("subscribe:device", { deviceId: device._id });

    const onStatus = (payload: {
      deviceId: string;
      status: DeviceStatus;
      qr?: string | null;
      waName?: string;
      waNumber?: string;
    }) => {
      if (payload.deviceId !== device._id) return;
      setStatus(payload.status);
      if (payload.qr !== undefined) setQr(payload.qr || null);
      onUpdated?.({
        _id: device._id,
        status: payload.status,
        qr: payload.qr ?? undefined,
        waName: payload.waName,
        waNumber: payload.waNumber,
      });
      if (payload.status === "connected") {
        toast.success(`${device.name} is now connected`);
      }
    };

    const onQr = (payload: { deviceId: string; qr: string }) => {
      if (payload.deviceId !== device._id) return;
      setQr(payload.qr);
      setStatus("qr");
    };

    socket.on("device:status", onStatus);
    socket.on("device:qr", onQr);

    return () => {
      socket.emit("unsubscribe:device", { deviceId: device._id });
      socket.off("device:status", onStatus);
      socket.off("device:qr", onQr);
    };
  }, [device, onUpdated]);

  async function startConnect() {
    if (!device) return;
    setRequesting(true);
    try {
      await api(`/devices/${device._id}/connect`, { method: "POST" });
      toast.message("Requesting QR…");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Connect failed");
    } finally {
      setRequesting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="size-5 text-primary" />
            {device?.name ?? "Device"}
          </DialogTitle>
          <DialogDescription>
            Open WhatsApp → <strong>Linked devices</strong> → <strong>Link a device</strong> and scan
            the QR below.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 flex items-center justify-center">
          <DeviceStatusBadge status={status ?? "disconnected"} />
        </div>

        <div className="mt-4 grid place-items-center">
          {status === "connected" ? (
            <div className="flex flex-col items-center gap-2 py-6 text-center">
              <CheckCircle2 className="size-12 text-emerald-500" />
              <p className="text-sm font-medium">Linked successfully</p>
              {device?.waName && (
                <p className="text-xs text-muted-foreground">
                  Signed in as {device.waName}
                </p>
              )}
            </div>
          ) : qr ? (
            <div className="rounded-2xl border bg-white p-3 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="WhatsApp QR" width={280} height={280} />
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-6 text-muted-foreground">
              <Loader2 className="size-8 animate-spin" />
              <p className="text-sm">Waiting for QR…</p>
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button onClick={startConnect} disabled={requesting} variant="outline">
            <RefreshCcw className="size-4" /> Re-issue QR
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
