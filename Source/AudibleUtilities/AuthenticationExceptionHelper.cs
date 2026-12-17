namespace AudibleUtilities;

public static class AuthenticationExceptionHelper
{
	public static bool IsAuthenticationFailure(Exception ex)
	{
		if (ex is AggregateException aggregate)
		{
			return aggregate.InnerExceptions.Any(IsAuthenticationFailure)
				|| (aggregate.InnerException is not null && IsAuthenticationFailure(aggregate.InnerException));
		}

		for (var current = ex; current is not null; current = current.InnerException)
		{
			if (current is AuthenticationRequiredException)
				return true;

			if (current is AudibleApi.NotAuthenticatedException)
				return true;

			if (current is InvalidOperationException { Message: var message }
				&& message.Contains("ADP token is null", StringComparison.Ordinal))
				return true;
		}

		return false;
	}

	/// <summary>True only for clearly-transient failures (timeout, network, 5xx/429); anything ambiguous or auth-shaped is false.</summary>
	public static bool IsTransientFailure(Exception ex)
	{
		if (ex is AggregateException aggregate)
			return aggregate.InnerExceptions.Count > 0 && aggregate.InnerExceptions.All(IsTransientFailure);

		var transient = false;
		for (var current = ex; current is not null; current = current.InnerException)
		{
			if (current is AuthenticationRequiredException or AudibleApi.NotAuthenticatedException)
				return false;

			// the refresh call takes no caller token, so a cancellation here is HttpClient's own timeout
			if (current is OperationCanceledException or TimeoutException or System.IO.IOException or System.Net.Sockets.SocketException)
				transient = true;
			else if (current is System.Net.Http.HttpRequestException http
				&& (http.StatusCode is null || (int)http.StatusCode >= 500 || http.StatusCode == System.Net.HttpStatusCode.TooManyRequests))
				transient = true;
		}

		return transient;
	}

	/// <summary>
	/// Finds the <see cref="AuthenticationRequiredException"/> in <paramref name="ex"/> or its inner chain, which is
	/// the one that knows which account needs a login.
	/// </summary>
	public static AuthenticationRequiredException? FindAuthenticationRequired(Exception ex)
	{
		for (var current = ex; current is not null; current = current.InnerException)
		{
			if (current is AuthenticationRequiredException auth)
				return auth;
		}

		if (ex is AggregateException aggregate)
		{
			foreach (var inner in aggregate.InnerExceptions)
			{
				if (FindAuthenticationRequired(inner) is { } found)
					return found;
			}
		}

		return null;
	}
}
