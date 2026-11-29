using System.Net;
using System.Text.Json;
using Microsoft.VisualStudio.TestTools.UnitTesting;

namespace LibationEngine.Tests;

public partial class ApiTests
{
	[TestMethod]
	public async Task Activity_lists_the_start_and_the_first_cycle_newest_first()
	{
		await using var h = new Harness(api: true);
		await h.WaitIdleAfterFirstCycle();

		await Eventually(async () =>
		{
			using var doc = JsonDocument.Parse(await h.Http.GetStringAsync(h.Base + "/api/activity"));
			var messages = doc.RootElement.GetProperty("entries").EnumerateArray().Select(e => e.GetProperty("message").GetString()).ToList();
			return messages.Contains("Liberate finished: nothing new to download") && messages.Contains("Library scan started") && messages.Any(m => m!.StartsWith("libationd"));
		});

		using var doc = JsonDocument.Parse(await h.Http.GetStringAsync(h.Base + "/api/activity?kind=scan&limit=1"));
		var entries = doc.RootElement.GetProperty("entries");
		Assert.AreEqual(1, entries.GetArrayLength());
		Assert.AreEqual("scan", entries[0].GetProperty("kind").GetString());
		StringAssert.StartsWith(entries[0].GetProperty("message").GetString(), "Library scan finished");
		Assert.AreEqual("info", entries[0].GetProperty("level").GetString());
		Assert.IsTrue(doc.RootElement.TryGetProperty("startedAt", out _));
		Assert.AreEqual(JsonValueKind.Array, doc.RootElement.GetProperty("accounts").ValueKind);

		Assert.AreEqual(HttpStatusCode.BadRequest, (await h.Http.GetAsync(h.Base + "/api/activity?kind=nope")).StatusCode);
	}

	[TestMethod]
	public async Task Activity_events_reach_the_event_stream()
	{
		await using var h = new Harness(api: true);
		await h.WaitIdleAfterFirstCycle();

		using var request = new HttpRequestMessage(HttpMethod.Get, h.Base + "/api/events");
		using var response = await h.Http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
		using var reader = new StreamReader(await response.Content.ReadAsStreamAsync());
		Assert.AreEqual(HttpStatusCode.OK, (await h.Http.PostAsync(h.Base + "/api/queue/pause", null)).StatusCode);

		using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
		string? data = null;
		var lastEvent = "";
		while (data is null && await reader.ReadLineAsync(timeout.Token) is { } line)
		{
			if (line.StartsWith("event: "))
				lastEvent = line[7..];
			else if (line.StartsWith("data: ") && lastEvent == "ActivityRecorded")
				data = line[6..];
		}

		Assert.IsNotNull(data);
		using var doc = JsonDocument.Parse(data);
		Assert.AreEqual("Queue paused", doc.RootElement.GetProperty("entry").GetProperty("message").GetString());
	}

	[TestMethod]
	public async Task Logs_follow_the_daemon_log_after_an_id()
	{
		await using var h = new Harness(api: true);
		await h.WaitIdleAfterFirstCycle();

		using var first = JsonDocument.Parse(await h.Http.GetStringAsync(h.Base + "/api/logs"));
		var lastId = first.RootElement.GetProperty("lastId").GetInt64();

		var marker = $"status page marker {Guid.NewGuid():N}";
		Serilog.Log.Logger.Warning("{Marker} token=abc", marker);

		using var next = JsonDocument.Parse(await h.Http.GetStringAsync($"{h.Base}/api/logs?after={lastId}&level=warning"));
		var lines = next.RootElement.GetProperty("lines").EnumerateArray().ToList();
		var line = lines.Single(l => l.GetProperty("message").GetString()!.Contains(marker));
		Assert.AreEqual("warning", line.GetProperty("level").GetString());
		Assert.DoesNotContain("abc", line.GetProperty("message").GetString()!);
		Assert.IsTrue(lines.All(l => l.GetProperty("id").GetInt64() > lastId));

		Assert.AreEqual(HttpStatusCode.BadRequest, (await h.Http.GetAsync(h.Base + "/api/logs?level=verbose")).StatusCode);
	}
}
