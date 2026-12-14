import { currentUser, setupAvailable, localMode } from "@/lib/auth";
import { snapshot } from "@/lib/snapshot";
import { validDateKey, localDateKey } from "@/features/timetable/engine";
import { WorkspaceProvider } from "@/components/workspace";
import Shell from "@/components/shell";
import Login from "@/components/login";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await currentUser();
  const params = await searchParams;
  if (!user) {
    const setup = await setupAvailable();
    return <Login mode={setup ? "setup" : params.auth === "signup" ? "signup" : "login"} />;
  }
  const chosen = params.date;
  const date = validDateKey(chosen) ? chosen : localDateKey();
  const data = await snapshot(user.id, date, true);
  return (
    <WorkspaceProvider
      initial={data}
      initialView={typeof params.view === "string" ? params.view : undefined}
      initialSelection={typeof params.item === "string" ? params.item : null}
      initialDate={date}
      local={localMode()}
      email={user.email}
    >
      <Shell />
    </WorkspaceProvider>
  );
}
