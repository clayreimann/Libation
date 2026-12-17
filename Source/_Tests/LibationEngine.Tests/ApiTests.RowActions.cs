using Microsoft.VisualStudio.TestTools.UnitTesting;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Threading.Tasks;

namespace LibationEngine.Tests;

public partial class ApiTests
{
	[TestMethod]
	public async Task Liberating_split_by_chapter_uses_the_split_job_and_still_conflicts_with_a_queued_book()
	{
		await using var h = new Harness(api: true);
		await h.WaitIdleAfterFirstCycle();
		var release = new TaskCompletionSource();
		h.Outcome = async _ => { await release.Task; return ProcessBookResult.Success; };

		var response = await h.Http.PostAsync(h.Base + "/api/library/B000000001/liberate?splitByChapter=true", null);
		Assert.AreEqual(HttpStatusCode.Accepted, response.StatusCode);
		CollectionAssert.AreEqual(new[] { "B000000001" }, h.SplitJobs);

		Assert.AreEqual(HttpStatusCode.Conflict, (await h.Http.PostAsync(h.Base + "/api/library/B000000001/liberate", null)).StatusCode);
		Assert.AreEqual(HttpStatusCode.NotFound, (await h.Http.PostAsync(h.Base + "/api/library/nope/liberate?splitByChapter=true", null)).StatusCode);

		release.SetResult();
		await h.Queue.Runner!;
	}

	[TestMethod]
	public async Task Liberating_without_split_does_not_use_the_split_job()
	{
		await using var h = new Harness(api: true);
		await h.WaitIdleAfterFirstCycle();

		Assert.AreEqual(HttpStatusCode.Accepted, (await h.Http.PostAsync(h.Base + "/api/library/B000000001/liberate?splitByChapter=false", null)).StatusCode);
		Assert.AreEqual(0, h.SplitJobs.Count);
		await h.Queue.Runner!;
	}

	[TestMethod]
	public async Task Liberating_pdfs_queues_a_pdf_job_for_each_book_that_needs_one()
	{
		await using var h = new Harness(api: true);
		await h.WaitIdleAfterFirstCycle();
		var release = new TaskCompletionSource();
		h.Outcome = async _ => { await release.Task; return ProcessBookResult.Success; };

		var response = await h.Http.PostAsync(h.Base + "/api/library/liberate-pdfs", null);
		Assert.AreEqual(HttpStatusCode.Accepted, response.StatusCode);
		using (var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync()))
		{
			Assert.AreEqual(1, doc.RootElement.GetProperty("updated").GetInt32());
			CollectionAssert.AreEqual(new[] { "nope" }, doc.RootElement.GetProperty("missing").EnumerateArray().Select(e => e.GetString()).ToArray());
		}
		CollectionAssert.AreEqual(new[] { "B000000001" }, h.PdfJobs);

		using (var again = JsonDocument.Parse(await (await h.Http.PostAsync(h.Base + "/api/library/liberate-pdfs", null)).Content.ReadAsStringAsync()))
			Assert.AreEqual("conflict", again.RootElement.GetProperty("results")[0].GetProperty("result").GetString());

		release.SetResult();
		await h.Queue.Runner!;
	}

	[TestMethod]
	public async Task Auto_status_reports_by_default_and_applies_on_request()
	{
		await using var h = new Harness(api: true);

		var report = await h.Http.SendAsync(Send(HttpMethod.Post, h.Base + "/api/library/status-auto", "{\"asins\":[\"B000000001\",\"B000000002\",\"nope\"],\"setNotDownloaded\":true}"));
		Assert.AreEqual(HttpStatusCode.OK, report.StatusCode);
		using (var doc = JsonDocument.Parse(await report.Content.ReadAsStringAsync()))
		{
			CollectionAssert.AreEqual(new[] { "B000000001" }, doc.RootElement.GetProperty("toDownloaded").EnumerateArray().Select(e => e.GetString()).ToArray());
			CollectionAssert.AreEqual(new[] { "B000000002" }, doc.RootElement.GetProperty("toNotDownloaded").EnumerateArray().Select(e => e.GetString()).ToArray());
			CollectionAssert.AreEqual(new[] { "nope" }, doc.RootElement.GetProperty("missing").EnumerateArray().Select(e => e.GetString()).ToArray());
			Assert.IsFalse(doc.RootElement.GetProperty("applied").GetBoolean());
		}
		CollectionAssert.Contains(h.Data.Calls, "autostatus:True:True:False:B000000001,B000000002,nope");

		var applied = await h.Http.SendAsync(Send(HttpMethod.Post, h.Base + "/api/library/status-auto", "{\"asins\":[\"B000000001\"],\"apply\":true}"));
		using (var doc = JsonDocument.Parse(await applied.Content.ReadAsStringAsync()))
			Assert.IsTrue(doc.RootElement.GetProperty("applied").GetBoolean());
		CollectionAssert.Contains(h.Data.Calls, "autostatus:True:False:True:B000000001");

		Assert.AreEqual(HttpStatusCode.BadRequest, (await h.Http.SendAsync(Send(HttpMethod.Post, h.Base + "/api/library/status-auto", "{\"asins\":[]}"))).StatusCode);
		Assert.AreEqual(HttpStatusCode.BadRequest, (await h.Http.SendAsync(Send(HttpMethod.Post, h.Base + "/api/library/status-auto", "{\"asins\":[\"B000000001\"],\"setDownloaded\":false}"))).StatusCode);
	}
}
