import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useGetCalendarConnection, useConnectCalendar, useDisconnectCalendar } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { errMsg } from "@/lib/api";

export function CalendarConnection() {
  const status = useGetCalendarConnection({ query: { retry: false, refetchInterval: 30000 } });
  const connect = useConnectCalendar(), disconnect = useDisconnectCalendar(), qc = useQueryClient();
  const [message, setMessage] = useState("");
  const outcome = new URLSearchParams(window.location.search).get("calendar");
  async function start() {
    setMessage("");
    try {
      const result = await connect.mutateAsync();
      // Google consent must run in the top-level browser, not an embedded webview.
      window.location.assign(result.authorizationUrl);
    } catch (e) { setMessage(errMsg(e)); }
  }
  async function remove() {
    setMessage("");
    try {
      const result = await disconnect.mutateAsync();
      // Remove event data and pending server state from all mounted Calendar queries.
      await qc.resetQueries({ predicate: q => q.queryKey.some(k => typeof k === "string" && k.includes("/calendar")) });
      await status.refetch();
      setMessage(result.message);
    } catch (e) { setMessage(errMsg(e)); }
  }
  return <div className="space-y-3" data-testid="calendar-connection">
    <h2 className="text-lg font-semibold">Your Google Calendar</h2>
    {outcome === "connected" && <p className="text-sm">Google authorization completed. Connection status is shown below.</p>}
    {outcome === "denied" && <p className="text-sm">Google authorization was cancelled. No new connection was saved.</p>}
    {status.isLoading ? <p className="text-sm">Checking your connection…</p> : status.isError ?
      <p role="alert" className="text-sm text-destructive">{errMsg(status.error)}</p> :
      <><p className="text-sm" data-testid="calendar-connection-status">{status.data?.connected ? `Connected: ${status.data.account}` : "Not connected"}</p>
        <p className="text-sm text-muted-foreground">{status.data?.message}</p></>}
    <p className="text-xs text-muted-foreground">Only your authorized account is used. Connecting does not grant tools permission or create any event. The builder’s workspace connection is disabled for users.</p>
    <div className="flex gap-2">
      <Button onClick={start} disabled={!status.data?.configured || connect.isPending || disconnect.isPending} data-testid="button-connect-calendar">
        {connect.isPending ? "Opening Google…" : status.data?.connected ? "Change Google account" : "Connect Google Calendar"}
      </Button>
      {(status.data?.connected || status.data?.connectionId) && <Button variant="outline" onClick={remove} disabled={disconnect.isPending || connect.isPending} data-testid="button-disconnect-calendar">Disconnect</Button>}
      {status.isError && <Button variant="outline" onClick={() => status.refetch()}>Retry</Button>}
    </div>
    {message && <p role="status" className="text-sm">{message}</p>}
  </div>;
}
