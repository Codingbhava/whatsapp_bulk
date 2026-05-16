"use client";

import Link from "next/link";
import {
  Smartphone,
  Megaphone,
  Send,
  CheckCircle2,
  MessageSquareReply,
  Plus,
  ArrowRight,
} from "lucide-react";
import { useFetch } from "@/lib/hooks/use-fetch";
import type { Campaign, Device } from "@/lib/types";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  CampaignStatusBadge,
  DeviceStatusBadge,
} from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { formatNumber, formatRelative } from "@/lib/format";

export default function DashboardPage() {
  const devices = useFetch<Device[]>("/devices");
  const campaigns = useFetch<Campaign[]>("/campaigns");

  const connectedDevices =
    devices.data?.filter((d) => d.status === "connected").length ?? 0;
  const runningCampaigns =
    campaigns.data?.filter((c) => c.status === "running").length ?? 0;
  const totalGreetings = (campaigns.data ?? []).reduce(
    (s, c) => s + (c.greetingSentCount ?? 0),
    0,
  );
  const totalReplies = (campaigns.data ?? []).reduce(
    (s, c) => s + (c.repliedCount ?? 0),
    0,
  );
  const totalSent = (campaigns.data ?? []).reduce(
    (s, c) => s + (c.actualSentCount ?? 0),
    0,
  );

  return (
    <>
      <PageHeader
        title="Overview"
        description="Real-time view of devices, campaigns, and delivery."
        actions={
          <Button asChild>
            <Link href="/campaigns">
              <Plus className="size-4" /> New campaign
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Devices online"
          value={`${connectedDevices}/${devices.data?.length ?? 0}`}
          icon={Smartphone}
          accent="success"
        />
        <StatCard
          label="Active campaigns"
          value={runningCampaigns}
          icon={Megaphone}
          accent="primary"
        />
        <StatCard
          label="Greetings sent"
          value={formatNumber(totalGreetings)}
          icon={Send}
          accent="info"
        />
        <StatCard
          label="Replies"
          value={formatNumber(totalReplies)}
          icon={MessageSquareReply}
          accent="warning"
        />
        <StatCard
          label="Messages sent"
          value={formatNumber(totalSent)}
          icon={CheckCircle2}
          accent="success"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Devices</CardTitle>
              <CardDescription>WhatsApp sessions</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/devices">
                View all <ArrowRight className="ml-1 size-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {devices.loading ? (
              <SkeletonRows />
            ) : !devices.data?.length ? (
              <EmptyState
                icon={Smartphone}
                title="No devices yet"
                description="Add a device and pair it with a WhatsApp QR scan."
                action={
                  <Button asChild>
                    <Link href="/devices">
                      <Plus className="size-4" /> Add device
                    </Link>
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y">
                {devices.data.slice(0, 5).map((d) => (
                  <li
                    key={d._id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{d.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        +{d.phoneNumber}
                        {d.waName ? ` · ${d.waName}` : ""}
                      </div>
                    </div>
                    <DeviceStatusBadge status={d.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent campaigns</CardTitle>
              <CardDescription>Last 5 by activity</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/campaigns">
                View all <ArrowRight className="ml-1 size-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {campaigns.loading ? (
              <SkeletonRows />
            ) : !campaigns.data?.length ? (
              <EmptyState
                icon={Megaphone}
                title="No campaigns yet"
                description="Create your first two-phase send."
                action={
                  <Button asChild>
                    <Link href="/campaigns">
                      <Plus className="size-4" /> New campaign
                    </Link>
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y">
                {campaigns.data.slice(0, 5).map((c) => (
                  <li key={c._id} className="flex items-center justify-between gap-3 py-3">
                    <Link
                      href={`/campaigns/${c._id}`}
                      className="min-w-0 flex-1 hover:opacity-80"
                    >
                      <div className="truncate text-sm font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatNumber(c.totalTargets)} targets ·{" "}
                        {formatNumber(c.actualSentCount)} sent ·{" "}
                        {formatRelative(c.updatedAt)}
                      </div>
                    </Link>
                    <CampaignStatusBadge status={c.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function SkeletonRows() {
  return (
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-12 animate-pulse rounded-lg bg-muted/60" />
      ))}
    </div>
  );
}
