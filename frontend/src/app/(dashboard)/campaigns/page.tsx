"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Megaphone,
  MoreVertical,
  Pause,
  Play,
  Square,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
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
import { Progress } from "@/components/ui/progress";
import { useFetch } from "@/lib/hooks/use-fetch";
import { api, ApiError } from "@/lib/api";
import { CampaignStatusBadge } from "@/components/status-badge";
import { CreateCampaignDialog } from "@/components/campaigns/create-campaign-dialog";
import { EmptyState } from "@/components/empty-state";
import type { Campaign, CampaignStatus } from "@/lib/types";
import { formatNumber, formatRelative, statusToLabel } from "@/lib/format";
import { getSocket } from "@/lib/socket";

export default function CampaignsPage() {
  const { data, loading, refetch } = useFetch<Campaign[]>("/campaigns");
  const [items, setItems] = useState<Campaign[]>([]);
  const [removeId, setRemoveId] = useState<string | null>(null);

  useEffect(() => {
    if (data) setItems(data);
  }, [data]);

  useEffect(() => {
    const socket = getSocket();
    const onProgress = (p: { campaignId: string; status?: CampaignStatus }) => {
      if (!p?.campaignId || !p.status) return;
      setItems((curr) =>
        curr.map((c) =>
          c._id === p.campaignId ? { ...c, status: p.status as CampaignStatus } : c,
        ),
      );
    };
    socket.on("campaign:progress", onProgress);
    return () => {
      socket.off("campaign:progress", onProgress);
    };
  }, []);

  async function action(
    id: string,
    verb: "start" | "pause" | "resume" | "cancel",
  ) {
    try {
      const updated = await api<Campaign>(`/campaigns/${id}/${verb}`, {
        method: "POST",
      });
      setItems((curr) => curr.map((c) => (c._id === id ? updated : c)));
      toast.success(`Campaign ${verb}d`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : `${verb} failed`);
    }
  }

  async function remove(id: string) {
    try {
      await api(`/campaigns/${id}`, { method: "DELETE" });
      setItems((curr) => curr.filter((c) => c._id !== id));
      toast.success("Campaign deleted");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Delete failed");
    } finally {
      setRemoveId(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Two-phase delivery: greeting first, actual message after reply."
        actions={
          <CreateCampaignDialog
            onCreated={(c) => setItems((curr) => [c, ...curr])}
          />
        }
      />

      {loading && !items.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-muted/60" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No campaigns yet"
          description="Create one to start sending."
          action={
            <CreateCampaignDialog
              onCreated={(c) => setItems((curr) => [c, ...curr])}
            />
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((c) => {
            const sent = c.actualSentCount ?? 0;
            const total = c.totalTargets || 1;
            const pct = Math.min(100, Math.round((sent / total) * 100));
            return (
              <Card key={c._id} className="overflow-hidden">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/campaigns/${c._id}`}
                          className="truncate text-base font-semibold hover:underline"
                        >
                          {c.name}
                        </Link>
                        <CampaignStatusBadge status={c.status} />
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {statusToLabel(c.mode)} · {c.deviceIds.length} device
                        {c.deviceIds.length === 1 ? "" : "s"} ·{" "}
                        {formatRelative(c.updatedAt)}
                      </div>
                      {c.description && (
                        <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                          {c.description}
                        </p>
                      )}
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="size-8">
                          <MoreVertical className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {c.status !== "running" && (
                          <DropdownMenuItem
                            onClick={() =>
                              action(c._id, c.status === "paused" ? "resume" : "start")
                            }
                          >
                            <Play className="mr-2 size-4" />
                            {c.status === "paused" ? "Resume" : "Start"}
                          </DropdownMenuItem>
                        )}
                        {c.status === "running" && (
                          <DropdownMenuItem onClick={() => action(c._id, "pause")}>
                            <Pause className="mr-2 size-4" /> Pause
                          </DropdownMenuItem>
                        )}
                        {(c.status === "running" || c.status === "paused") && (
                          <DropdownMenuItem onClick={() => action(c._id, "cancel")}>
                            <Square className="mr-2 size-4" /> Cancel
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => setRemoveId(c._id)}
                          className="text-destructive focus:text-destructive"
                        >
                          <Trash2 className="mr-2 size-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">
                        <Users className="-mt-0.5 mr-1 inline size-3" />
                        {formatNumber(sent)} / {formatNumber(c.totalTargets)} sent
                      </span>
                      <span className="font-medium">{pct}%</span>
                    </div>
                    <Progress value={pct} />
                  </div>

                  <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                    <Tile label="Greeted" value={c.greetingSentCount} />
                    <Tile label="Replied" value={c.repliedCount} />
                    <Tile label="Sent" value={c.actualSentCount} accent />
                    <Tile label="Failed" value={c.failedCount} bad />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <AlertDialog open={!!removeId} onOpenChange={(o) => !o && setRemoveId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              All targets and message history for this campaign will be removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => removeId && remove(removeId)}
            >
              Delete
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

function Tile({
  label,
  value,
  accent,
  bad,
}: {
  label: string;
  value: number;
  accent?: boolean;
  bad?: boolean;
}) {
  return (
    <div
      className={`rounded-lg border bg-card/50 px-2 py-2 ${
        accent ? "border-emerald-500/30 bg-emerald-500/5" : ""
      } ${bad && value > 0 ? "border-destructive/30 bg-destructive/5" : ""}`}
    >
      <div className="text-base font-semibold">{formatNumber(value)}</div>
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
    </div>
  );
}
