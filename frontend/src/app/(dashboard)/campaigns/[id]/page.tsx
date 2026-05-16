"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  FileDown,
  FileSpreadsheet,
  FileUp,
  Pause,
  Play,
  Search,
  Send,
  Square,
  Trash2,
  Users,
  CheckCircle2,
  MessageSquareReply,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { StatCard } from "@/components/stat-card";
import {
  CampaignStatusBadge,
  TargetStatusBadge,
} from "@/components/status-badge";
import { AddTargetDialog } from "@/components/campaigns/add-target-dialog";
import { EditCampaignDialog } from "@/components/campaigns/create-campaign-dialog";
import { useFetch } from "@/lib/hooks/use-fetch";
import { api, ApiError, downloadFile } from "@/lib/api";
import type {
  Campaign,
  CampaignStats,
  CampaignTarget,
  TargetStatus,
} from "@/lib/types";
import { formatDate, formatNumber, statusToLabel } from "@/lib/format";
import { getSocket } from "@/lib/socket";
import { API_BASE, TOKEN_STORAGE_KEY } from "@/lib/config";

const STATUSES: TargetStatus[] = [
  "pending",
  "greeting_sending",
  "greeting_sent",
  "replied",
  "actual_sending",
  "sent",
  "failed",
  "skipped",
];

const PAGE_SIZE = 50;

export default function CampaignDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();

  const campaignQ = useFetch<Campaign>(id ? `/campaigns/${id}` : null);
  const statsQ = useFetch<CampaignStats>(id ? `/campaigns/${id}/stats` : null);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [stats, setStats] = useState<CampaignStats | null>(null);

  // -- targets -------------------------------------------------------------
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const targetsQuery = useMemo(
    () => ({
      limit: PAGE_SIZE,
      skip: page * PAGE_SIZE,
      status: statusFilter === "all" ? undefined : statusFilter,
      q: q || undefined,
    }),
    [page, statusFilter, q],
  );
  const targetsQ = useFetch<{ total: number; items: CampaignTarget[] }>(
    id ? `/campaigns/${id}/targets` : null,
    { query: targetsQuery },
  );

  useEffect(() => {
    if (campaignQ.data) setCampaign(campaignQ.data);
  }, [campaignQ.data]);
  useEffect(() => {
    if (statsQ.data) setStats(statsQ.data);
  }, [statsQ.data]);

  // -- realtime updates ----------------------------------------------------
  const refetchStats = useCallback(() => statsQ.refetch(), [statsQ]);

  useEffect(() => {
    if (!id) return;
    const socket = getSocket();
    socket.emit("subscribe:campaign", { campaignId: id });

    const onProgress = (p: { campaignId: string; status?: Campaign["status"] }) => {
      if (p.campaignId !== id || !p.status) return;
      setCampaign((c) => (c ? { ...c, status: p.status as Campaign["status"] } : c));
      refetchStats();
    };
    const onTarget = (p: {
      campaignId: string;
      targetId: string;
      status: TargetStatus;
    }) => {
      if (p.campaignId !== id) return;
      targetsQ.refetch();
      refetchStats();
    };
    socket.on("campaign:progress", onProgress);
    socket.on("campaign:target", onTarget);
    return () => {
      socket.emit("unsubscribe:campaign", { campaignId: id });
      socket.off("campaign:progress", onProgress);
      socket.off("campaign:target", onTarget);
    };
  }, [id, refetchStats, targetsQ]);

  if (campaignQ.loading && !campaign) {
    return <div className="h-64 animate-pulse rounded-2xl bg-muted/60" />;
  }
  if (!campaign) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/campaigns">
            <ArrowLeft className="size-4" /> Back
          </Link>
        </Button>
        <p className="text-muted-foreground">Campaign not found.</p>
      </div>
    );
  }

  const sent = campaign.actualSentCount ?? 0;
  const total = campaign.totalTargets || 1;
  const pct = Math.min(100, Math.round((sent / total) * 100));

  async function action(verb: "start" | "pause" | "resume" | "cancel") {
    try {
      const updated = await api<Campaign>(`/campaigns/${id}/${verb}`, {
        method: "POST",
      });
      setCampaign(updated);
      toast.success(`Campaign ${verb}d`);
      refetchStats();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : `${verb} failed`);
    }
  }

  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link href="/campaigns">
            <ArrowLeft className="size-4" /> Campaigns
          </Link>
        </Button>
      </div>

      <div className="mb-6 flex flex-col items-start justify-between gap-3 md:flex-row md:items-center">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-2xl font-semibold tracking-tight">
              {campaign.name}
            </h1>
            <CampaignStatusBadge status={campaign.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {statusToLabel(campaign.mode)} ·{" "}
            {campaign.deviceIds.length} device
            {campaign.deviceIds.length === 1 ? "" : "s"}
            {campaign.startedAt
              ? ` · started ${formatDate(campaign.startedAt)}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <EditCampaignDialog
            campaign={campaign}
            disabled={campaign.status === "running"}
            onUpdated={(c) => {
              setCampaign(c);
              toast.success("Campaign updated");
            }}
          />
          {campaign.status !== "running" && (
            <Button
              onClick={() =>
                action(campaign.status === "paused" ? "resume" : "start")
              }
            >
              <Play className="size-4" />
              {campaign.status === "paused" ? "Resume" : "Start"}
            </Button>
          )}
          {campaign.status === "running" && (
            <Button variant="outline" onClick={() => action("pause")}>
              <Pause className="size-4" /> Pause
            </Button>
          )}
          {(campaign.status === "running" || campaign.status === "paused") && (
            <Button variant="outline" onClick={() => action("cancel")}>
              <Square className="size-4" /> Cancel
            </Button>
          )}
        </div>
      </div>

      <Card className="mb-6">
        <CardContent className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-medium">
              <Users className="-mt-0.5 mr-1 inline size-4" />
              Delivery progress
            </div>
            <div className="text-sm">
              <span className="font-semibold">{formatNumber(sent)}</span>
              <span className="text-muted-foreground"> / {formatNumber(campaign.totalTargets)} sent</span>
            </div>
          </div>
          <Progress value={pct} />
          <div className="mt-2 text-right text-xs text-muted-foreground">
            {pct}% complete
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Targets"
          value={formatNumber(stats?.total ?? campaign.totalTargets)}
          icon={Users}
          accent="primary"
        />
        <StatCard
          label="Greetings sent"
          value={formatNumber(
            (stats?.counts?.greeting_sent ?? 0) +
              (stats?.counts?.replied ?? 0) +
              (stats?.counts?.actual_sending ?? 0) +
              (stats?.counts?.sent ?? 0),
          )}
          icon={Send}
          accent="info"
        />
        <StatCard
          label="Replies"
          value={formatNumber(
            (stats?.counts?.replied ?? 0) +
              (stats?.counts?.actual_sending ?? 0) +
              (stats?.counts?.sent ?? 0),
          )}
          icon={MessageSquareReply}
          accent="warning"
        />
        <StatCard
          label="Delivered"
          value={formatNumber(stats?.counts?.sent ?? campaign.actualSentCount)}
          icon={CheckCircle2}
          accent="success"
        />
      </div>

      <TargetsSection
        campaignId={id}
        mode={campaign.mode}
        commonMessage={campaign.commonMessage}
        page={page}
        setPage={setPage}
        statusFilter={statusFilter}
        setStatusFilter={(s) => {
          setStatusFilter(s);
          setPage(0);
        }}
        q={q}
        setQ={(v) => {
          setQ(v);
          setPage(0);
        }}
        loading={targetsQ.loading}
        items={targetsQ.data?.items ?? []}
        total={targetsQ.data?.total ?? 0}
        onChanged={() => {
          targetsQ.refetch();
          campaignQ.refetch();
        }}
      />
    </>
  );
}

function TruncatedText({
  text,
  className,
  tone,
  maxWidth = "max-w-[14rem]",
}: {
  text?: string | null;
  className?: string;
  tone?: "default" | "muted" | "primary" | "success";
  maxWidth?: string;
}) {
  if (!text) {
    return <span className="text-muted-foreground">—</span>;
  }
  const toneClass =
    tone === "muted"
      ? "text-muted-foreground"
      : tone === "primary"
      ? "text-primary"
      : tone === "success"
      ? "text-emerald-500"
      : "";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "block truncate cursor-default",
            maxWidth,
            toneClass,
            className,
          )}
        >
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        align="start"
        className="max-w-sm whitespace-pre-wrap wrap-break-word"
      >
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

function TargetsSection({
  campaignId,
  mode,
  commonMessage,
  page,
  setPage,
  statusFilter,
  setStatusFilter,
  q,
  setQ,
  loading,
  items,
  total,
  onChanged,
}: {
  campaignId: string;
  mode: Campaign["mode"];
  commonMessage?: string;
  page: number;
  setPage: (n: number) => void;
  statusFilter: string;
  setStatusFilter: (s: string) => void;
  q: string;
  setQ: (s: string) => void;
  loading: boolean;
  items: CampaignTarget[];
  total: number;
  onChanged: () => void;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function importExcel(file: File) {
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api<{
        inserted: number;
        duplicates: number;
        invalid: number;
        total: number;
      }>(`/excel/campaigns/${campaignId}/import`, {
        method: "POST",
        body: fd,
      });
      toast.success(
        `Imported ${res.inserted} new${
          res.duplicates ? `, ${res.duplicates} duplicates` : ""
        }${res.invalid ? `, ${res.invalid} invalid` : ""}`,
      );
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Import failed");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function exportXlsx() {
    // Re-use direct fetch so the JWT header is attached.
    try {
      const token = localStorage.getItem(TOKEN_STORAGE_KEY);
      const res = await fetch(
        `${API_BASE}/excel/campaigns/${campaignId}/export`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `campaign-${campaignId}.xlsx`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 1000);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function removeTarget(targetId: string) {
    try {
      await api(`/campaigns/${campaignId}/targets/${targetId}`, {
        method: "DELETE",
      });
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Remove failed");
    }
  }

  return (
    <Card className="mt-6">
      <CardContent className="p-0">
        <div className="flex flex-col gap-3 border-b p-4 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search name or number"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="md:w-48">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {statusToLabel(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            <AddTargetDialog campaignId={campaignId} mode={mode} onAdded={onChanged} />
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importExcel(f);
              }}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileRef.current?.click()}
            >
              <FileUp className="size-4" /> Import xlsx
            </Button>
            <Button variant="outline" size="sm" onClick={exportXlsx}>
              <FileDown className="size-4" /> Export
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                downloadFile("/excel/template", "targets-template.xlsx")
              }
              title="Download template"
            >
              <FileSpreadsheet className="size-4" />
            </Button>
          </div>
        </div>

        {loading && !items.length ? (
          <div className="space-y-3 p-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-muted/60" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            No targets match the filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Number</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Greeting</TableHead>
                  <TableHead>Reply</TableHead>
                  <TableHead>Message sent</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((t) => {
                  // Mirror backend resolveActualText(): common modes always use
                  // the campaign's commonMessage; only INDIVIDUAL falls back to
                  // the per-row message column.
                  const actualText =
                    mode === "individual_message"
                      ? (t.message?.trim() || commonMessage?.trim()) || ""
                      : commonMessage?.trim() || "";
                  return (
                    <TableRow key={t._id}>
                      <TableCell className="whitespace-nowrap font-mono text-xs">
                        +{t.phoneNumber}
                      </TableCell>
                      <TableCell className="text-sm">
                        <TruncatedText text={t.name} maxWidth="max-w-[10rem]" />
                      </TableCell>
                      <TableCell>
                        <TargetStatusBadge status={t.status} />
                      </TableCell>
                      <TableCell className="text-xs">
                        {t.greetingText ? (
                          <div className="space-y-0.5">
                            <TruncatedText
                              text={t.greetingText}
                              tone="muted"
                              maxWidth="max-w-[12rem]"
                            />
                            {t.greetingSentAt && (
                              <div className="text-[10px] text-muted-foreground/70">
                                {formatDate(t.greetingSentAt)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {t.replyText ? (
                          <div className="space-y-0.5">
                            <TruncatedText
                              text={t.replyText}
                              tone="primary"
                              maxWidth="max-w-[14rem]"
                            />
                            {t.repliedAt && (
                              <div className="text-[10px] text-muted-foreground/70">
                                {formatDate(t.repliedAt)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {t.actualSentAt ? (
                          <div className="space-y-0.5">
                            <TruncatedText
                              text={actualText || "(empty body)"}
                              tone="success"
                              maxWidth="max-w-[16rem]"
                            />
                            <div className="text-[10px] text-muted-foreground/70">
                              {formatDate(t.actualSentAt)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          onClick={() => removeTarget(t._id)}
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex items-center justify-between border-t p-3 text-xs text-muted-foreground">
          <span>
            {total === 0
              ? "0 targets"
              : `${page * PAGE_SIZE + 1}–${Math.min(
                  (page + 1) * PAGE_SIZE,
                  total,
                )} of ${formatNumber(total)}`}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage(Math.max(0, page - 1))}
            >
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={(page + 1) * PAGE_SIZE >= total}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
