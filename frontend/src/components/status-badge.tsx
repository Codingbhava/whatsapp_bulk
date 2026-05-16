import { cn } from "@/lib/utils";

type Tone = "success" | "info" | "warning" | "destructive" | "muted" | "primary";

const tones: Record<Tone, string> = {
  success:
    "bg-emerald-500/10 text-emerald-600 ring-emerald-500/20 dark:text-emerald-400",
  info: "bg-sky-500/10 text-sky-600 ring-sky-500/20 dark:text-sky-400",
  warning:
    "bg-amber-500/10 text-amber-600 ring-amber-500/20 dark:text-amber-400",
  destructive:
    "bg-destructive/10 text-destructive ring-destructive/20",
  muted: "bg-muted text-muted-foreground ring-border",
  primary: "bg-primary/10 text-primary ring-primary/25",
};

export function StatusPill({
  tone = "muted",
  pulse = false,
  className,
  children,
}: {
  tone?: Tone;
  pulse?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
        tones[tone],
        className,
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full bg-current",
          pulse && "animate-pulse",
        )}
      />
      {children}
    </span>
  );
}

import type { DeviceStatus, CampaignStatus, TargetStatus } from "@/lib/types";

export function DeviceStatusBadge({ status }: { status: DeviceStatus }) {
  const map: Record<DeviceStatus, { tone: Tone; label: string; pulse?: boolean }> = {
    connected: { tone: "success", label: "Connected", pulse: true },
    connecting: { tone: "info", label: "Connecting", pulse: true },
    qr: { tone: "warning", label: "Awaiting QR", pulse: true },
    disconnected: { tone: "muted", label: "Disconnected" },
    logged_out: { tone: "destructive", label: "Logged out" },
    error: { tone: "destructive", label: "Error" },
  };
  const { tone, label, pulse } = map[status] ?? { tone: "muted", label: status };
  return (
    <StatusPill tone={tone} pulse={pulse}>
      {label}
    </StatusPill>
  );
}

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  const map: Record<CampaignStatus, { tone: Tone; label: string; pulse?: boolean }> = {
    draft: { tone: "muted", label: "Draft" },
    running: { tone: "success", label: "Running", pulse: true },
    paused: { tone: "warning", label: "Paused" },
    completed: { tone: "info", label: "Completed" },
    cancelled: { tone: "destructive", label: "Cancelled" },
  };
  const { tone, label, pulse } = map[status];
  return (
    <StatusPill tone={tone} pulse={pulse}>
      {label}
    </StatusPill>
  );
}

export function TargetStatusBadge({ status }: { status: TargetStatus }) {
  const map: Record<TargetStatus, { tone: Tone; label: string }> = {
    pending: { tone: "muted", label: "Pending" },
    greeting_sending: { tone: "info", label: "Greeting…" },
    greeting_sent: { tone: "info", label: "Greeting sent" },
    replied: { tone: "primary", label: "Replied" },
    actual_sending: { tone: "warning", label: "Sending…" },
    sent: { tone: "success", label: "Sent" },
    failed: { tone: "destructive", label: "Failed" },
    skipped: { tone: "muted", label: "Skipped" },
  };
  const { tone, label } = map[status];
  return <StatusPill tone={tone}>{label}</StatusPill>;
}
