"use client";

import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, MessagesSquare, Inbox } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { useFetch } from "@/lib/hooks/use-fetch";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StatusPill } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import type {
  Device,
  Campaign,
  MessageLog,
  MessageDirection,
  MessageKind,
} from "@/lib/types";
import { formatDate } from "@/lib/format";

const KINDS: MessageKind[] = ["greeting", "reply", "actual", "other"];
const DIRS: MessageDirection[] = ["out", "in"];
const PAGE_SIZE = 50;

const kindTone: Record<MessageKind, "primary" | "success" | "info" | "muted"> = {
  greeting: "info",
  reply: "primary",
  actual: "success",
  other: "muted",
};

export default function MessagesPage() {
  const [page, setPage] = useState(0);
  const [deviceId, setDeviceId] = useState<string>("all");
  const [campaignId, setCampaignId] = useState<string>("all");
  const [kind, setKind] = useState<string>("all");
  const [direction, setDirection] = useState<string>("all");

  const devices = useFetch<Device[]>("/devices");
  const campaigns = useFetch<Campaign[]>("/campaigns");

  const query = useMemo(
    () => ({
      limit: PAGE_SIZE,
      skip: page * PAGE_SIZE,
      deviceId: deviceId === "all" ? undefined : deviceId,
      campaignId: campaignId === "all" ? undefined : campaignId,
      kind: kind === "all" ? undefined : kind,
      direction: direction === "all" ? undefined : direction,
    }),
    [page, deviceId, campaignId, kind, direction],
  );

  const { data, loading } = useFetch<{ total: number; items: MessageLog[] }>(
    "/messages",
    { query },
  );

  const items = data?.items ?? [];
  const total = data?.total ?? 0;

  const deviceName = (id?: string) =>
    devices.data?.find((d) => d._id === id)?.name ?? "—";
  const campaignName = (id?: string) =>
    campaigns.data?.find((c) => c._id === id)?.name ?? "—";

  return (
    <>
      <PageHeader
        title="Messages"
        description="Full audit log of greetings, replies, and actual sends."
      />

      <Card className="mb-4">
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={deviceId} onValueChange={(v) => { setDeviceId(v); setPage(0); }}>
            <SelectTrigger>
              <SelectValue placeholder="Device" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All devices</SelectItem>
              {devices.data?.map((d) => (
                <SelectItem key={d._id} value={d._id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={campaignId} onValueChange={(v) => { setCampaignId(v); setPage(0); }}>
            <SelectTrigger>
              <SelectValue placeholder="Campaign" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All campaigns</SelectItem>
              {campaigns.data?.map((c) => (
                <SelectItem key={c._id} value={c._id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={kind} onValueChange={(v) => { setKind(v); setPage(0); }}>
            <SelectTrigger>
              <SelectValue placeholder="Kind" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All kinds</SelectItem>
              {KINDS.map((k) => (
                <SelectItem key={k} value={k}>
                  {k}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={direction} onValueChange={(v) => { setDirection(v); setPage(0); }}>
            <SelectTrigger>
              <SelectValue placeholder="Direction" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">In & out</SelectItem>
              {DIRS.map((d) => (
                <SelectItem key={d} value={d}>
                  {d === "in" ? "Incoming" : "Outgoing"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {loading && !items.length ? (
            <div className="space-y-3 p-6">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-10 animate-pulse rounded bg-muted/60" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Inbox}
                title="No messages yet"
                description="Messages appear here once a campaign starts."
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead>Direction</TableHead>
                      <TableHead>Number</TableHead>
                      <TableHead>Device</TableHead>
                      <TableHead>Campaign</TableHead>
                      <TableHead>Text</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((m) => (
                      <TableRow key={m._id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {formatDate(m.sentAt ?? m.createdAt)}
                        </TableCell>
                        <TableCell>
                          <StatusPill tone={kindTone[m.kind]}>{m.kind}</StatusPill>
                        </TableCell>
                        <TableCell>
                          {m.direction === "out" ? (
                            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                              <ArrowUpRight className="size-3" /> out
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-primary">
                              <ArrowDownLeft className="size-3" /> in
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-mono text-xs">
                          {m.phoneNumber ? `+${m.phoneNumber}` : "—"}
                        </TableCell>
                        <TableCell className="text-xs">
                          {deviceName(m.deviceId)}
                        </TableCell>
                        <TableCell className="text-xs">
                          {campaignName(m.campaignId)}
                        </TableCell>
                        <TableCell className="max-w-[320px]">
                          <div className="line-clamp-2 text-sm">
                            {m.text || (
                              <span className="text-muted-foreground">
                                {m.error ?? (m.mediaType ? `[${m.mediaType}]` : "—")}
                              </span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex items-center justify-between border-t p-3 text-xs text-muted-foreground">
                <span>
                  Showing {page * PAGE_SIZE + 1}–
                  {Math.min((page + 1) * PAGE_SIZE, total)} of {total}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                  >
                    Prev
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={(page + 1) * PAGE_SIZE >= total}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <p className="mt-3 text-center text-xs text-muted-foreground">
        <MessagesSquare className="mr-1 inline size-3" />
        Greetings + replies + actual sends are stored with full context.
      </p>
    </>
  );
}
