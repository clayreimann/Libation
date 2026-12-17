using AudibleApi;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Threading.Tasks;

namespace AudibleUtilities.Tests;

[TestClass]
public class TransientFailureClassifierTests
{
	private static Exception Wrapped(Exception inner) => new Exception("Error ensuring valid state", inner);

	[TestMethod]
	public void http_client_timeout_is_transient()
		=> Assert.IsTrue(AuthenticationExceptionHelper.IsTransientFailure(
			Wrapped(new TaskCanceledException("The request was canceled due to the configured HttpClient.Timeout of 30 seconds elapsing.", new TimeoutException()))));

	[TestMethod]
	public void http_503_is_transient()
		=> Assert.IsTrue(AuthenticationExceptionHelper.IsTransientFailure(
			Wrapped(new HttpRequestException("unavailable", null, HttpStatusCode.ServiceUnavailable))));

	[TestMethod]
	public void http_429_is_transient()
		=> Assert.IsTrue(AuthenticationExceptionHelper.IsTransientFailure(
			new HttpRequestException("slow down", null, HttpStatusCode.TooManyRequests)));

	[TestMethod]
	public void http_without_status_socket_and_io_errors_are_transient()
	{
		Assert.IsTrue(AuthenticationExceptionHelper.IsTransientFailure(Wrapped(new HttpRequestException("no route"))));
		Assert.IsTrue(AuthenticationExceptionHelper.IsTransientFailure(Wrapped(new SocketException())));
		Assert.IsTrue(AuthenticationExceptionHelper.IsTransientFailure(Wrapped(new IOException("reset"))));
	}

	[TestMethod]
	public void http_401_is_not_transient()
		=> Assert.IsFalse(AuthenticationExceptionHelper.IsTransientFailure(
			new HttpRequestException("denied", null, HttpStatusCode.Unauthorized)));

	[TestMethod]
	public void rejected_refresh_token_is_not_transient()
		=> Assert.IsFalse(AuthenticationExceptionHelper.IsTransientFailure(
			Wrapped(new Exception("No access_token in response"))));

	[TestMethod]
	public void auth_exceptions_are_not_transient_even_with_a_transient_cause()
	{
		var cause = new TimeoutException();
		Assert.IsFalse(AuthenticationExceptionHelper.IsTransientFailure(
			new AuthenticationRequiredException(new Account("user@example.com"), "need login", cause)));
		Assert.IsFalse(AuthenticationExceptionHelper.IsTransientFailure(new NotAuthenticatedException(null, null, "nope", cause)));
	}

	[TestMethod]
	public void transient_failure_does_not_flag_the_scan_as_needing_login()
		=> Assert.IsFalse(AuthenticationExceptionHelper.IsAuthenticationFailure(
			Wrapped(new TaskCanceledException("timeout"))));
}
