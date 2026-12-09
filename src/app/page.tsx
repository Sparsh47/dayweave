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
  if (!user) return <Login setup={await setupAvailable()} />;
  const chosen = (await searchParams).date;
  const date = validDateKey(chosen) ? chosen : localDateKey();
  const data = JSON.parse(JSON.stringify(await snapshot(user.id, date)));
  return (
    <WorkspaceProvider
      initial={data}
      initialDate={date}
      local={localMode()}
      email={user.email}
    >
      <Shell />
    </WorkspaceProvider>
  );
}
