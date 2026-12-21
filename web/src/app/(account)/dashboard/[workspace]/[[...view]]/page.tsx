import { notFound } from "next/navigation";
import { uuid } from "@/lib/resources";
import Overview from "@/features/analytics/overview";
import Keys from "@/features/keys/keys";
import Settings from "@/features/workspace/settings";
import { Applications, ApplicationView } from "@/features/applications/apps";
import { Endpoints, EndpointView } from "@/features/endpoints/endpoints";
import { History, EventView } from "@/features/events/history";
import { DeliveryView } from "@/features/deliveries/detail";
import { Playground } from "@/features/events/playground";
export default async function Page({
  params,
}: {
  params: Promise<{ workspace: string; view?: string[] }>;
}) {
  const { workspace, view = [] } = await params;
  const [section, id] = view;
  if (!uuid.test(workspace) || view.length > 2) notFound();
  if (section === "events" && id === "publish") return <Playground />;
  if (id) {
    if (!uuid.test(id)) notFound();
    switch (section) {
      case "applications":
        return <ApplicationView id={id} />;
      case "endpoints":
        return <EndpointView id={id} />;
      case "events":
        return <EventView id={id} />;
      case "deliveries":
        return <DeliveryView id={id} />;
      default:
        notFound();
    }
  }
  switch (section) {
    case undefined:
      return <Overview />;
    case "api-keys":
      return <Keys />;
    case "workspace":
      return <Settings />;
    case "applications":
      return <Applications />;
    case "endpoints":
      return <Endpoints />;
    case "events":
      return <History events />;
    case "deliveries":
      return <History />;
    default:
      notFound();
  }
}
