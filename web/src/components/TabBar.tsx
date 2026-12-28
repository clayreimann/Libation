import { useLive } from "../live";
import { routeHref, type Route } from "../route";
import { Icon } from "./Icon";

/** The phone layout's bottom navigation. */
export function TabBar({ page }: { page: Route["page"] }) {
  const { queue, status } = useLive();
  const needLogin = status?.accountsNeedingLogin?.length ?? 0;
  const active = queue.jobs.length + queue.pending.length + (queue.waiting ? 1 : 0);
  return (
    <nav className="tabbar" aria-label="Sections">
      <a href={routeHref({ page: "library" })} className={page === "library" ? "current" : ""}>
        <Icon name="library" size={22} />
        <span>Library</span>
      </a>
      <a href={routeHref({ page: "queue" })} className={page === "queue" ? "current" : ""}>
        <span className="tab-icon">
          <Icon name="queue" size={22} />
          {active > 0 && <span className="tab-badge">{active}</span>}
          {active === 0 && queue.stats.errors > 0 && <span className="tab-badge bad">!</span>}
        </span>
        <span>Queue</span>
      </a>
      <a href={routeHref({ page: "status" })} className={page === "status" ? "current" : ""}>
        <Icon name="pulse" size={22} />
        <span>Status</span>
      </a>
      <a href={routeHref({ page: "accounts" })} className={page === "accounts" ? "current" : ""}>
        <span className="tab-icon">
          <Icon name="account" size={22} />
          {needLogin > 0 && <span className="tab-badge bad">!</span>}
        </span>
        <span>Accounts</span>
      </a>
      <a href={routeHref({ page: "settings" })} className={page === "settings" ? "current" : ""}>
        <Icon name="gear" size={22} />
        <span>Settings</span>
      </a>
    </nav>
  );
}
