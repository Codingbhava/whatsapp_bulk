"use client";

import { useCallback, useEffect, useState } from "react";
import {
  LogOut,
  MoreVertical,
  Power,
  QrCode,
  Smartphone,
  Trash2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useFetch } from "@/lib/hooks/use-fetch";
import { api, ApiError } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { DeviceStatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { AddDeviceDialog } from "@/components/devices/add-device-dialog";
import { QrDialog } from "@/components/devices/qr-dialog";
import type { Device, DeviceStatus } from "@/lib/types";
import { formatRelative } from "@/lib/format";

export default function DevicesPage() {
  const { data, loading, refetch } = useFetch<Device[]>("/devices");
  const [devices, setDevices] = useState<Device[]>([]);
  const [qrDevice, setQrDevice] = useState<Device | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);

  useEffect(() => {
    if (data) setDevices(data);
  }, [data]);

  const patchDevice = useCallback((patch: Partial<Device> & { _id: string }) => {
    setDevices((curr) =>
      curr.map((d) => (d._id === patch._id ? { ...d, ...patch } : d)),
    );
  }, []);

  // Global status feed — keep the list in sync without manual refresh.
  useEffect(() => {
    const socket = getSocket();
    const onStatus = (payload: {
      deviceId: string;
      status: DeviceStatus;
      qr?: string | null;
      waName?: string;
      waNumber?: string;
    }) => {
      patchDevice({
        _id: payload.deviceId,
        status: payload.status,
        qr: payload.qr ?? undefined,
        waName: payload.waName,
        waNumber: payload.waNumber,
      });
    };
    socket.on("device:status", onStatus);
    return () => {
      socket.off("device:status", onStatus);
    };
  }, [patchDevice]);

  async function connect(d: Device) {
    setQrDevice(d);
    try {
      await api(`/devices/${d._id}/connect`, { method: "POST" });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Connect failed");
    }
  }

  async function disconnect(d: Device) {
    try {
      await api(`/devices/${d._id}/disconnect`, { method: "POST" });
      toast.success(`${d.name} disconnected`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Disconnect failed");
    }
  }

  async function logout(d: Device) {
    try {
      await api(`/devices/${d._id}/logout`, { method: "POST" });
      toast.success(`${d.name} signed out`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Sign out failed");
    }
  }

  async function remove(id: string) {
    try {
      await api(`/devices/${id}`, { method: "DELETE" });
      setDevices((curr) => curr.filter((d) => d._id !== id));
      toast.success("Device removed");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Remove failed");
    } finally {
      setRemoveId(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Devices"
        description="Connect a WhatsApp account per device. Multiple devices help spread load and avoid blocks."
        actions={
          <AddDeviceDialog
            onCreated={(d) => {
              setDevices((curr) => [d, ...curr]);
              connect(d);
            }}
          />
        }
      />

      {loading && !devices.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-muted/60" />
          ))}
        </div>
      ) : devices.length === 0 ? (
        <EmptyState
          icon={Smartphone}
          title="No devices yet"
          description="Add a device to scan its WhatsApp QR and start sending."
          action={
            <AddDeviceDialog
              onCreated={(d) => {
                setDevices((curr) => [d, ...curr]);
                connect(d);
              }}
            />
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {devices.map((d) => (
            <Card key={d._id} className="overflow-hidden">
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
                      <Smartphone className="size-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{d.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        +{d.phoneNumber}
                      </div>
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="size-8">
                        <MoreVertical className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => connect(d)}>
                        <QrCode className="mr-2 size-4" /> Connect / Show QR
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => disconnect(d)}>
                        <Power className="mr-2 size-4" /> Disconnect
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => logout(d)}>
                        <LogOut className="mr-2 size-4" /> Sign out (clear creds)
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => setRemoveId(d._id)}
                        className="text-destructive focus:text-destructive"
                      >
                        <Trash2 className="mr-2 size-4" /> Remove device
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="mt-4 flex items-center justify-between">
                  <DeviceStatusBadge status={d.status} />
                  <span className="text-xs text-muted-foreground">
                    {d.lastConnectedAt
                      ? `online ${formatRelative(d.lastConnectedAt)}`
                      : "never connected"}
                  </span>
                </div>

                {d.waName && (
                  <div className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-xs">
                    Linked as <span className="font-medium">{d.waName}</span>
                    {d.waNumber && (
                      <span className="text-muted-foreground"> · +{d.waNumber}</span>
                    )}
                  </div>
                )}
                {d.lastError && d.status !== "connected" && (
                  <div className="mt-3 rounded-lg bg-destructive/5 px-3 py-2 text-xs text-destructive">
                    {d.lastError}
                  </div>
                )}

                <div className="mt-4 flex gap-2">
                  <Button
                    size="sm"
                    className="flex-1"
                    onClick={() => connect(d)}
                    disabled={d.status === "connected"}
                  >
                    <Zap className="size-4" />
                    {d.status === "connected" ? "Connected" : "Connect"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1"
                    onClick={() => disconnect(d)}
                    disabled={d.status !== "connected"}
                  >
                    <Power className="size-4" />
                    Disconnect
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <QrDialog
        device={qrDevice}
        onOpenChange={(open) => !open && setQrDevice(null)}
        onUpdated={patchDevice}
      />

      <AlertDialog open={!!removeId} onOpenChange={(o) => !o && setRemoveId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove device?</AlertDialogTitle>
            <AlertDialogDescription>
              This will sign out and delete the device. Any in-flight campaigns assigned
              to it will stop on this device.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => removeId && remove(removeId)}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <button type="button" onClick={refetch} className="sr-only">
        refresh
      </button>
    </>
  );
}
