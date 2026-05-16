"use client";

import { useEffect, useState } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Plus, Save, Trash2, Timer, Hash, Hourglass, KeyRound } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useFetch } from "@/lib/hooks/use-fetch";
import { api, ApiError } from "@/lib/api";
import type { Settings } from "@/lib/types";

const schema = z
  .object({
    minDelaySec: z.number().int().min(1, "Must be at least 1s"),
    maxDelaySec: z.number().int().min(1, "Must be at least 1s"),
    maxPerHour: z.number().int().min(1),
    noReplyTimeoutMinutes: z.number().int().min(0),
    greetings: z
      .array(z.object({ value: z.string().min(1, "Required") }))
      .min(1, "At least one greeting"),
  })
  .refine((v) => v.minDelaySec <= v.maxDelaySec, {
    path: ["maxDelaySec"],
    message: "Max must be ≥ min",
  });

type FormValues = z.infer<typeof schema>;

const pwSchema = z
  .object({
    currentPassword: z.string().min(4),
    newPassword: z.string().min(6),
    confirm: z.string().min(6),
  })
  .refine((d) => d.newPassword === d.confirm, {
    path: ["confirm"],
    message: "Passwords don't match",
  });

type PwValues = z.infer<typeof pwSchema>;

export default function SettingsPage() {
  const { data, loading, refetch } = useFetch<Settings>("/settings");
  const [saving, setSaving] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      minDelaySec: 30,
      maxDelaySec: 45,
      maxPerHour: 80,
      noReplyTimeoutMinutes: 0,
      greetings: [{ value: "Hi" }],
    },
  });
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "greetings",
  });

  useEffect(() => {
    if (data) {
      form.reset({
        minDelaySec: Math.round((data.minDelayMs ?? 30000) / 1000),
        maxDelaySec: Math.round((data.maxDelayMs ?? 45000) / 1000),
        maxPerHour: data.maxPerHour,
        noReplyTimeoutMinutes: data.noReplyTimeoutMinutes ?? 0,
        greetings: (data.greetings ?? []).map((value) => ({ value })),
      });
    }
  }, [data, form]);

  async function onSubmit(values: FormValues) {
    setSaving(true);
    try {
      await api("/settings", {
        method: "PATCH",
        body: {
          minDelayMs: values.minDelaySec * 1000,
          maxDelayMs: values.maxDelaySec * 1000,
          maxPerHour: values.maxPerHour,
          noReplyTimeoutMinutes: values.noReplyTimeoutMinutes,
          greetings: values.greetings.map((g) => g.value.trim()).filter(Boolean),
        },
      });
      toast.success("Settings saved");
      refetch();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  // -- password change form ---------------------------------------------------
  const pwForm = useForm<PwValues>({
    resolver: zodResolver(pwSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirm: "" },
  });
  const [changing, setChanging] = useState(false);
  async function onChangePassword(values: PwValues) {
    setChanging(true);
    try {
      await api("/auth/change-password", {
        method: "POST",
        body: {
          currentPassword: values.currentPassword,
          newPassword: values.newPassword,
        },
      });
      toast.success("Password updated");
      pwForm.reset();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Change failed");
    } finally {
      setChanging(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Settings"
        description="Pacing, anti-block, greetings and account."
      />

      {loading ? (
        <div className="h-72 animate-pulse rounded-2xl bg-muted/60" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-6 lg:col-span-2"
          >
            <Card>
              <CardHeader>
                <CardTitle>Send pacing</CardTitle>
                <CardDescription>
                  Each send waits a random delay picked uniformly between min and max
                  seconds. Applies to both greetings and post-reply actual messages,
                  per device.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-sm">
                    <span className="text-muted-foreground">
                      <Timer className="size-4" />
                    </span>
                    Delay between sends (random range)
                  </Label>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="minDelaySec" className="text-xs text-muted-foreground">
                        Min (seconds)
                      </Label>
                      <Input
                        id="minDelaySec"
                        type="number"
                        min={1}
                        {...form.register("minDelaySec", { valueAsNumber: true })}
                      />
                      {form.formState.errors.minDelaySec && (
                        <p className="mt-1 text-xs text-destructive">
                          {form.formState.errors.minDelaySec.message}
                        </p>
                      )}
                    </div>
                    <div>
                      <Label htmlFor="maxDelaySec" className="text-xs text-muted-foreground">
                        Max (seconds)
                      </Label>
                      <Input
                        id="maxDelaySec"
                        type="number"
                        min={1}
                        {...form.register("maxDelaySec", { valueAsNumber: true })}
                      />
                      {form.formState.errors.maxDelaySec && (
                        <p className="mt-1 text-xs text-destructive">
                          {form.formState.errors.maxDelaySec.message}
                        </p>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Default 30–45s. A new random value is rolled before every send.
                  </p>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field
                    icon={<Hash className="size-4" />}
                    label="Max messages per hour, per device"
                    help="Hard cap in any rolling 60-minute window."
                    htmlFor="maxPerHour"
                    error={form.formState.errors.maxPerHour?.message}
                  >
                    <Input
                      id="maxPerHour"
                      type="number"
                      {...form.register("maxPerHour", { valueAsNumber: true })}
                    />
                  </Field>
                  <Field
                    icon={<Hourglass className="size-4" />}
                    label="No-reply timeout (minutes)"
                    help="0 = wait forever. Otherwise auto-cancel targets that don't reply."
                    htmlFor="noReplyTimeoutMinutes"
                    error={form.formState.errors.noReplyTimeoutMinutes?.message}
                  >
                    <Input
                      id="noReplyTimeoutMinutes"
                      type="number"
                      {...form.register("noReplyTimeoutMinutes", { valueAsNumber: true })}
                    />
                  </Field>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Greeting messages</CardTitle>
                <CardDescription>
                  One of these is randomly picked for the first message (phase 1).
                  Once the contact replies, the actual message is sent.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {fields.map((field, i) => (
                  <div key={field.id} className="flex items-center gap-2">
                    <Controller
                      control={form.control}
                      name={`greetings.${i}.value` as const}
                      render={({ field: f }) => (
                        <Input
                          placeholder="e.g. Hello"
                          value={f.value}
                          onChange={f.onChange}
                        />
                      )}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => remove(i)}
                      disabled={fields.length === 1}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => append({ value: "" })}
                >
                  <Plus className="size-4" /> Add greeting
                </Button>
              </CardContent>
            </Card>

            <div className="flex justify-end">
              <Button type="submit" disabled={saving}>
                <Save className="size-4" />
                {saving ? "Saving…" : "Save settings"}
              </Button>
            </div>
          </form>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="size-4" /> Account
              </CardTitle>
              <CardDescription>Change the admin password.</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={pwForm.handleSubmit(onChangePassword)}
                className="space-y-4"
              >
                <div className="space-y-2">
                  <Label htmlFor="currentPassword">Current password</Label>
                  <Input
                    id="currentPassword"
                    type="password"
                    {...pwForm.register("currentPassword")}
                  />
                  {pwForm.formState.errors.currentPassword && (
                    <p className="text-xs text-destructive">
                      {pwForm.formState.errors.currentPassword.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="newPassword">New password</Label>
                  <Input
                    id="newPassword"
                    type="password"
                    {...pwForm.register("newPassword")}
                  />
                  {pwForm.formState.errors.newPassword && (
                    <p className="text-xs text-destructive">
                      {pwForm.formState.errors.newPassword.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm">Confirm password</Label>
                  <Input
                    id="confirm"
                    type="password"
                    {...pwForm.register("confirm")}
                  />
                  {pwForm.formState.errors.confirm && (
                    <p className="text-xs text-destructive">
                      {pwForm.formState.errors.confirm.message}
                    </p>
                  )}
                </div>
                <Separator />
                <Button type="submit" className="w-full" disabled={changing}>
                  {changing ? "Updating…" : "Update password"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}

function Field({
  icon,
  label,
  help,
  htmlFor,
  error,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  help?: string;
  htmlFor: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor} className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">{icon}</span>
        {label}
      </Label>
      {children}
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
