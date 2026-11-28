using ApplicationServices;
using Microsoft.VisualStudio.TestTools.UnitTesting;

namespace LibationCli.Tests;

/// <summary>
/// serve --reconcile-on-start used to exit 3 when every account needed a login, so Docker restarted it in a loop
/// and the web UI that the login is done from never stayed up.
/// </summary>
[TestClass]
public class ReconcileMayContinueTests
{
	private static AccountScanOutcome Ok(string id) => new(id, id, "us", true, false, 10, null);
	private static AccountScanOutcome NeedsLogin(string id) => new(id, id, "us", false, true, 0, "login required");
	private static AccountScanOutcome Broken(string id) => new(id, id, "us", false, false, 0, "Audible returned HTML");

	[TestMethod]
	public void A_full_or_partial_scan_continues()
	{
		Assert.IsTrue(ServeOptions.ReconcileMayContinue(0, [Ok("a")]));
		Assert.IsTrue(ServeOptions.ReconcileMayContinue((int)ExitCode.ScanPartlyFailed, [Ok("a"), Broken("b")]));
	}

	[TestMethod]
	public void Every_account_needing_a_login_still_starts_the_daemon()
		=> Assert.IsTrue(ServeOptions.ReconcileMayContinue((int)ExitCode.RunTimeError, [NeedsLogin("a"), NeedsLogin("b")]));

	[TestMethod]
	public void Any_other_total_failure_still_stops_it()
	{
		Assert.IsFalse(ServeOptions.ReconcileMayContinue((int)ExitCode.RunTimeError, [NeedsLogin("a"), Broken("b")]));
		Assert.IsFalse(ServeOptions.ReconcileMayContinue((int)ExitCode.RunTimeError, null));
		Assert.IsFalse(ServeOptions.ReconcileMayContinue((int)ExitCode.RunTimeError, []));
	}
}
