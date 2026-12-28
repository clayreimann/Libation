namespace LibationEngine.Contracts;

public sealed record StatusDto(
	string State,
	DateTimeOffset? LastRun,
	DateTimeOffset? LastSuccess,
	int? ScanExitCode,
	int? LiberateExitCode,
	DateTimeOffset? NextRun,
	int IntervalSeconds,
	string? Version,
	IReadOnlyList<string> AccountsNeedingLogin,
	bool AccountsManagedByImport);

public static class AuthStates
{
	public const string SignedIn = "signedIn", NeedsLogin = "needsLogin";
}

public static class CredentialKinds
{
	public const string Modern = "modern", Legacy = "legacy", None = "none";
}

public sealed record AccountDto(
	string AccountId,
	string? AccountName,
	string? Locale,
	bool LibraryScan,
	string AuthState,
	string Credentials,
	IReadOnlyList<string> AdditionalLocales);

public sealed record AccountPatchRequest(string? AccountName, bool? LibraryScan);

/// <summary>Accounts are ids or names; Locale narrows them (or all accounts) to one marketplace, for an id that exists in several.</summary>
public sealed record ScanRequest(IReadOnlyList<string>? Accounts, string? Locale = null);

public sealed record SeriesDto(string Name, string? Order, float Index, string Asin);

public sealed record RatingDto(float Overall, float Performance, float Story);

public sealed record SeriesBookDto(string Asin, string Title, string? Order);

/// <summary>Books are in series order, as the desktop grid sorts them; LiberatedCount is those with a liberated audiobook.</summary>
public sealed record SeriesGroupDto(string SeriesId, string Name, int BookCount, int LiberatedCount, IReadOnlyList<SeriesBookDto> Books);

public record BookDto(
	string Asin,
	string Title,
	string? Subtitle,
	IReadOnlyList<string> Authors,
	IReadOnlyList<string> Narrators,
	IReadOnlyList<SeriesDto> Series,
	int LengthInMinutes,
	string BookStatus,
	string? PdfStatus,
	DateTime DateAdded,
	string Account,
	string Locale,
	string ContentType,
	bool IsPodcastEpisode,
	string Tags,
	bool InTrash,
	IReadOnlyList<string> Categories,
	RatingDto ProductRating,
	RatingDto MyRating,
	bool HasPdf,
	bool IsAudiblePlus,
	DateTime? IncludedUntil,
	DateTime? LastDownloaded,
	string? LastDownloadedVersion,
	string? LastDownloadedFormat,
	bool IsSpatial,
	string? PictureId,
	string? ParentAsin,
	bool AbsentFromLastScan,
	bool PartialDownload,
	bool IsPodcastParent);

/// <summary>A <see cref="BookDto"/> plus the fields too heavy for list payloads.</summary>
public sealed record BookDetailDto : BookDto
{
	public BookDetailDto(BookDto book) : base(book) { }

	public string? Description { get; init; }
	public string? Publisher { get; init; }
	public string? Language { get; init; }
	public string? Copyright { get; init; }
	public bool IsAbridged { get; init; }
	public DateTime? DatePublished { get; init; }
	public IReadOnlyList<IReadOnlyList<string>> CategoryLadders { get; init; } = [];
	public bool AudioFileExists { get; init; }
}

/// <summary>Desktop status-bar counts; Partial has a half-downloaded file, Unavailable is absent from the last scan.</summary>
public sealed record BackupCountsDto(
	int Total,
	int Liberated,
	int Partial,
	int NotLiberated,
	int Error,
	int Unavailable,
	int PdfLiberated,
	int PdfNotLiberated,
	int PdfUnavailable);

public sealed record LibraryPageDto(int Total, int Offset, int Limit, IReadOnlyList<BookDto> Items);

/// <summary>Books has no particular order. Parents are podcast parent rows, listed apart as they are not books.</summary>
public sealed record WholeLibraryDto(IReadOnlyList<BookDto> Books, IReadOnlyList<BookDto> Parents);

/// <summary>Asins are exported in the order given.</summary>
public sealed record ExportRequest(string? Format, IReadOnlyList<string>? Asins, bool? Trash = null);

/// <summary>Total counts every match; Asins is capped at 50000.</summary>
public sealed record LibraryAsinsDto(int Total, IReadOnlyList<string> Asins);

/// <summary>Code and Retryable are set only where a client can act on them, such as the two login-complete 400s.</summary>
public sealed record ErrorDto(string Error, string? Code = null, bool? Retryable = null);

public static class ErrorCodes
{
	public const string NotFinalUrl = "notFinalUrl", Rejected = "rejected";
}

public sealed record QueueJobDto(string Id, string Asin, string Title, string State);

public sealed record PendingDecisionDto(long Id, string Reason, string? JobId, IReadOnlyList<string> Allowed);

public sealed record VolumeDto(string Root, long? FreeBytes, long RequiredBytes);

public sealed record QueueWaitDto(
	long Id,
	string Reason,
	DateTimeOffset Since,
	DateTimeOffset? NextCheck,
	string? JobId,
	IReadOnlyList<string> Allowed,
	IReadOnlyList<VolumeDto>? Volumes);

/// <summary>Queued waiting, completed and errors count as the desktop queue's do; RunningSince is null when no run is in progress.</summary>
public sealed record QueueStatsDto(int Queued, int Completed, int Errors, DateTimeOffset? RunningSince);

/// <summary>Paused is the user's hold on starting new books, separate from <see cref="Pending"/> and <see cref="Waiting"/>.</summary>
public sealed record QueueDto(
	bool Running,
	IReadOnlyList<QueueJobDto> Jobs,
	IReadOnlyList<PendingDecisionDto> Pending,
	QueueWaitDto? Waiting,
	bool Paused,
	QueueStatsDto Stats);

/// <summary>Outcome is removed for a queued job and cancelling for a running one, which finishes as cancelled.</summary>
public sealed record CancelJobDto(string Id, string Outcome);

/// <summary>Body of <c>POST /api/queue/jobs/{id}/move</c>; To is top, up, down or bottom.</summary>
public sealed record MoveRequest(string? To);

public sealed record FinishedJobDto(string Id, string Asin, string Title, string Result, string Status, DateTimeOffset FinishedAt);

public sealed record JobLogLineDto(DateTimeOffset At, string Level, string Message);

/// <summary>Dropped counts older lines pushed out of the bounded log.</summary>
public sealed record JobLogDto(string JobId, int Dropped, IReadOnlyList<JobLogLineDto> Lines);

/// <summary>Body of a decision POST; <see cref="Action"/>, <see cref="ApplyToAll"/> and <see cref="Remember"/> apply to badBook only.</summary>
public sealed record DecisionRequest(string? Decision, string? Action = null, bool ApplyToAll = false, bool Remember = false);

/// <summary>Body of <c>PUT /api/library/{asin}/tags</c>; blank clears the tags.</summary>
public sealed record TagsRequest(string? Tags);

/// <summary>Body of <c>PUT /api/library/{asin}/status</c>; Status is liberated or notLiberated.</summary>
public sealed record StatusRequest(string? Status);

/// <summary>Body of bulk library actions; at most 5000 ASINs.</summary>
public sealed record BulkRequest(IReadOnlyList<string>? Asins);

/// <summary>Body of <c>PUT /api/library/tags</c>; Tags replaces, Add and Remove edit, and Tags excludes the other two.</summary>
public sealed record BulkTagsRequest(IReadOnlyList<string>? Asins, string? Tags = null, string? Add = null, string? Remove = null);

/// <summary>
/// Body of <c>POST /api/library/status-auto</c>, the desktop's "Set 'Downloaded' status automatically": books whose
/// audio file is on disk become liberated (SetDownloaded) and books with none become not liberated (SetNotDownloaded).
/// Apply false only reports what would change.
/// </summary>
public sealed record AutoStatusRequest(IReadOnlyList<string>? Asins, bool SetDownloaded = true, bool SetNotDownloaded = false, bool Apply = false);

/// <summary>What <c>POST /api/library/status-auto</c> changed, or would change when Applied is false; Missing lists unknown ASINs.</summary>
public sealed record AutoStatusDto(IReadOnlyList<string> ToDownloaded, IReadOnlyList<string> ToNotDownloaded, IReadOnlyList<string> Missing, bool Applied);

/// <summary>Body of <c>PUT /api/library/status</c> and <c>/pdf-status</c>; Status is liberated or notLiberated.</summary>
public sealed record BulkStatusRequest(IReadOnlyList<string>? Asins, string? Status);

/// <summary>Body of <c>PUT /api/library/{asin}/rating</c>; each star count is 0 to 5, and a zero Overall changes nothing, as in the desktop grid.</summary>
public sealed record RatingRequest(int? Overall, int? Performance, int? Story);

/// <summary>Body of <c>POST /api/library/{asin}/locate</c>; Path is an absolute audio file under the Books folder.</summary>
public sealed record LocateRequest(string? Path);

/// <summary>Body of <c>POST /api/library/locate-scan</c>; Folder is an absolute folder under the Books folder.</summary>
public sealed record LocateScanRequest(string? Folder);

/// <summary>State is idle, running, completed or failed. Found counts audio files carrying an ASIN, Matched those whose book is in the library, Updated the books newly marked liberated.</summary>
public sealed record LocateScanDto(string State, string? Folder, int Found, int Matched, int Updated, string? Error, DateTimeOffset? StartedAt, DateTimeOffset? FinishedAt);

/// <summary>Body of <c>POST /api/library/quality-scan</c>; Asins limits the scan (default: every liberated book), Widevine defaults to the Use Widevine setting.</summary>
public sealed record QualityScanRequest(IReadOnlyList<string>? Asins, bool? Widevine);

/// <summary>Codec is as desktop shows it (AAC-LC, xHE-AAC, EC-3, AC-4, MP3); Bitrate is kbps.</summary>
public sealed record QualityDto(string Codec, int Bitrate);

/// <summary>A book whose available bitrate is at least 15% above the downloaded file's, the desktop threshold.</summary>
public sealed record QualityResultDto(string Asin, string Title, QualityDto CurrentQuality, QualityDto AvailableQuality);

/// <summary>State is idle, running, cancelling, completed, cancelled or failed. Results lists the upgrades found so far, and is null in running and cancelling events.</summary>
public sealed record QualityScanDto(string State, bool Widevine, int Total, int Scanned, int Failed, IReadOnlyList<QualityResultDto>? Results, string? Error, DateTimeOffset? StartedAt, DateTimeOffset? FinishedAt);

/// <summary>Body of <c>POST /api/library/quality-scan/apply</c>; Asins come from the last scan's results.</summary>
public sealed record QualityApplyRequest(IReadOnlyList<string>? Asins);

/// <summary>Marked books are NotLiberated again; Missing lists ASINs not in the last scan's results. The flags report settings changed to fetch the better audio.</summary>
public sealed record QualityApplyDto(int Marked, IReadOnlyList<string> Missing, bool WidevineEnabled, bool XHeAacRequested, bool AccountsMarkedForReRegistration);

/// <summary>Type is Clip, Note, Bookmark or LastHeard; Start and End are seconds into the book.</summary>
public sealed record BookmarkDto(string Type, double Start, double? End, string? Note, string? Title, DateTimeOffset Created);

/// <summary>Result is ok, notFound or conflict.</summary>
public sealed record BulkItemDto(string Asin, string Result);

/// <summary>Updated counts ok items; Missing lists the notFound ASINs; Results has every ASIN in request order.</summary>
public sealed record BulkResultDto(int Updated, IReadOnlyList<string> Missing, IReadOnlyList<BulkItemDto> Results);

public sealed record NamingSettingsDto(string FolderTemplate, string FileTemplate, string ChapterFileTemplate, string ChapterTitleTemplate);

public sealed record DownloadSettingsDto(
	string Quality,
	bool OverwriteExisting,
	bool UseWidevine,
	bool RequestXheAac,
	string SpatialAudioCodec,
	bool DownloadCoverArt,
	bool DownloadClipsBookmarks,
	string ClipsBookmarksFileFormat,
	bool CreateCueSheet,
	bool SaveMetadataToFile,
	bool RetainAaxFile,
	bool SplitFilesByChapter,
	bool MergeOpeningAndEndCredits,
	bool StripUnabridged,
	bool StripAudibleBrandAudio,
	bool DecryptToLossy,
	bool MoveMoovToBeginning,
	bool CombineNestedChapterTitles,
	bool AllowLibationFixup,
	bool UseCoverAsFolderIcon,
	int MinimumFileDuration,
	string CreationTime,
	string LastWriteTime);

public sealed record QueueSettingsDto(
	int MaxConcurrentDownloads,
	long DownloadSpeedLimit,
	string DailyDownloadLimit,
	int DailyDownloadLimitQuantity,
	string DailyDownloadLimitUnit,
	string BadBook);

public sealed record LibrarySettingsDto(
	bool ImportEpisodes,
	bool ImportPlusTitles,
	bool DownloadEpisodes,
	bool AutoDownloadEpisodes,
	bool SavePodcastsToParentFolder);

/// <summary>Enabled is auto-upload after liberation; the API token is never returned, only whether one is set.</summary>
public sealed record AudiobookshelfSettingsDto(bool Enabled, bool IncludePdfs, bool ServerConfigured, string? ServerUrl, bool TokenSet, string? LibraryId, string? FolderId, bool PushProgressAfterUpload);

public sealed record Mp3SettingsDto(
	bool TargetBitrate,
	int Bitrate,
	bool ConstantBitrate,
	bool MatchSourceBitrate,
	int VbrQuality,
	bool DownsampleMono,
	string EncoderQuality,
	int MaxSampleRate);

/// <summary>Character is empty for the "all other invalid characters" row; the first six rows are mandatory.</summary>
public sealed record ReplacementDto(string Character, string Replacement, string Description, bool Mandatory);

public sealed record FolderCheckDto(string? Path, bool Exists, bool Writable);

public sealed record FoldersDto(FolderCheckDto Books, FolderCheckDto InProgress);

/// <summary>Curated, non-secret settings; no tokens, key files or account data. RestartRequired is set only on a PATCH response.</summary>
public sealed record SettingsDto(
	string? Books,
	string InProgress,
	NamingSettingsDto Naming,
	DownloadSettingsDto Download,
	QueueSettingsDto Queue,
	LibrarySettingsDto Library,
	AudiobookshelfSettingsDto Audiobookshelf,
	Mp3SettingsDto Mp3,
	string LogLevel,
	IReadOnlyList<ReplacementDto> ReplacementCharacters,
	FoldersDto Folders,
	IReadOnlyList<string>? RestartRequired = null);

public sealed record NamingPatch(string? FolderTemplate, string? FileTemplate, string? ChapterFileTemplate, string? ChapterTitleTemplate);

public sealed record DownloadPatch(
	string? Quality,
	bool? OverwriteExisting,
	bool? UseWidevine,
	bool? RequestXheAac,
	string? SpatialAudioCodec,
	bool? DownloadCoverArt,
	bool? DownloadClipsBookmarks,
	string? ClipsBookmarksFileFormat,
	bool? CreateCueSheet,
	bool? SaveMetadataToFile,
	bool? RetainAaxFile,
	bool? SplitFilesByChapter,
	bool? MergeOpeningAndEndCredits,
	bool? StripUnabridged,
	bool? StripAudibleBrandAudio,
	bool? DecryptToLossy,
	bool? MoveMoovToBeginning,
	bool? CombineNestedChapterTitles,
	bool? AllowLibationFixup,
	bool? UseCoverAsFolderIcon,
	int? MinimumFileDuration,
	string? CreationTime,
	string? LastWriteTime);

public sealed record Mp3Patch(
	bool? TargetBitrate,
	int? Bitrate,
	bool? ConstantBitrate,
	bool? MatchSourceBitrate,
	int? VbrQuality,
	bool? DownsampleMono,
	string? EncoderQuality,
	int? MaxSampleRate);

public sealed record QueuePatch(string? DailyDownloadLimit, int? DailyDownloadLimitQuantity, string? DailyDownloadLimitUnit, string? BadBook);

public sealed record LibraryPatch(bool? ImportEpisodes, bool? ImportPlusTitles, bool? DownloadEpisodes, bool? AutoDownloadEpisodes, bool? SavePodcastsToParentFolder);

/// <summary>ApiToken is write-only. Null clears ServerUrl, ApiToken, LibraryId or FolderId; naming a new LibraryId without a FolderId clears the folder.</summary>
public sealed record AudiobookshelfPatch(bool? Enabled, bool? IncludePdfs, string? ServerUrl, string? ApiToken, string? LibraryId, string? FolderId, bool? PushProgressAfterUpload);

public sealed record ReplacementPatch(string? Character, string? Replacement, string? Description);

/// <summary>Body of <c>PATCH /api/settings</c>; only present keys change. A null InProgress resets it to the default; every other key rejects null.</summary>
public sealed record SettingsPatchRequest(
	string? Books,
	string? InProgress,
	NamingPatch? Naming,
	DownloadPatch? Download,
	Mp3Patch? Mp3,
	QueuePatch? Queue,
	LibraryPatch? Library,
	AudiobookshelfPatch? Audiobookshelf,
	string? LogLevel,
	IReadOnlyList<ReplacementPatch>? ReplacementCharacters);

/// <summary>A rejected PATCH: Fields maps the dotted key (for example <c>naming.folderTemplate</c>) to its message.</summary>
public sealed record FieldErrorsDto(string Error, IReadOnlyDictionary<string, string> Fields);

/// <summary>Body of <c>POST /api/settings/templates/preview</c>; Kind is folder, file, chapterFile or chapterTitle.</summary>
/// <remarks>FolderTemplate is a draft used for the folder part of file and chapterFile previews; null means the saved one.</remarks>
public sealed record TemplatePreviewRequest(string? Template, string? Kind, string? Asin, string? FolderTemplate = null);

/// <summary>Preview is null when the template is invalid.</summary>
public sealed record TemplatePreviewDto(bool Valid, IReadOnlyList<string> Errors, IReadOnlyList<string> Warnings, string? Preview, TemplatePathPartsDto? Parts);

/// <summary>A path preview by origin; Folder is null when the draft folder template is invalid and empty when it adds no folder.</summary>
public sealed record TemplatePathPartsDto(string BooksDir, string? Folder, string FileName, string Extension, string Separator);

/// <summary>Body of <c>GET /api/settings/templates/tags</c>.</summary>
public sealed record TemplateTagsDto(IReadOnlyList<TemplateTagDto> Tags, IReadOnlyList<TemplateExampleDto> Examples);

/// <summary>Group is book, series, account, audioFile, chapter or conditional; Kinds are the templates that accept the tag.</summary>
public sealed record TemplateTagDto(string Name, string Syntax, string Insert, string Description, string Group, IReadOnlyList<string> Kinds);

public sealed record TemplateExampleDto(string Title, string Template, string Kind);

public sealed record QuickFilterDto(string Filter, string? Name = null);

public sealed record QuickFiltersDto(bool UseDefault, IReadOnlyList<QuickFilterDto> Filters);

/// <summary>Body of <c>POST /api/accounts/login</c>; AccountId may be omitted only when exactly one account uses that locale.</summary>
public sealed record LoginStartRequest(string? AccountId, string? Locale, string? DeviceRegistration = null);

/// <summary>Open Url in a browser, sign in, then post the final address-bar URL to <c>/api/accounts/login/{loginId}</c> before ExpiresAt.</summary>
public sealed record LoginStartDto(string LoginId, string Url, DateTimeOffset ExpiresAt);

/// <summary>Body of <c>POST /api/accounts/login/{loginId}</c>; treat the URL like a password.</summary>
public sealed record LoginCompleteRequest(string? ResponseUrl);

public sealed record LoginCancelDto(string LoginId);

/// <summary>One open sign-in as <c>GET /api/accounts/login</c> lists it; Url is the sign-in address, never a response URL.</summary>
public sealed record PendingLoginDto(string LoginId, string AccountId, string Locale, string Url, DateTimeOffset ExpiresAt);

/// <summary>Body of <c>POST /api/audiobookshelf/test</c>; omitted fields use the saved ones.</summary>
public sealed record AudiobookshelfTestRequest(string? Url, string? Token);

/// <summary>Code is unreachable, unauthorized, badUrl, notConfigured or serverError when Ok is false.</summary>
public sealed record AudiobookshelfTestDto(bool Ok, string? ServerVersion = null, string? User = null, string? Error = null, string? Code = null);

public sealed record AudiobookshelfFolderDto(string Id, string Path);

public sealed record AudiobookshelfLibraryDto(string Id, string Name, string MediaType, IReadOnlyList<AudiobookshelfFolderDto> Folders);

/// <summary>One playable file of a book, as <c>GET /api/library/{asin}/audio/files</c> lists them in play order; <c>?file=</c> on the audio route takes Index. DurationSec is null when the format cannot be read.</summary>
public sealed record AudioFileDto(int Index, string Name, string ContentType, long SizeBytes, double? DurationSec);

/// <summary>StartSec runs across all files; FileStartSec is within the file at FileIndex. DurationSec is null when the file's length is unknown.</summary>
public sealed record ChapterDto(int Index, string Title, double StartSec, double? DurationSec, int FileIndex, double FileStartSec);

public sealed record AudibleProgressDto(long PositionMs, DateTimeOffset? LastUpdated);

public sealed record AudiobookshelfProgressDto(double CurrentTimeSec, bool IsFinished, DateTimeOffset? LastUpdate);

/// <summary>Either side is null when that service has no position for the book.</summary>
public sealed record BookProgressDto(AudibleProgressDto? Audible, AudiobookshelfProgressDto? Audiobookshelf, string? AbsItemId);

/// <summary>Body of <c>POST /api/library/{asin}/progress/push-abs</c>; Force overwrites newer server progress and DryRun changes nothing.</summary>
public sealed record ProgressPushRequest(bool? Force, bool? DryRun);

/// <summary>Body of <c>POST /api/library/progress/push-abs</c>; at most 5000 ASINs.</summary>
public sealed record BulkProgressPushRequest(IReadOnlyList<string>? Asins, bool? Force);

/// <summary>Outcome is pushed, skipped or failed; Reason explains a skip or failure.</summary>
public sealed record ProgressPushDto(string Asin, string Outcome, string? Reason = null, double? PositionSec = null);

/// <summary>Body of <c>POST /api/library/remove-from-audible</c>; at most 100 ASINs. Confirm must be exactly <c>remove {N} from audible</c>, N counting distinct ASINs.</summary>
public sealed record RemoveFromAudibleRequest(IReadOnlyList<string>? Asins, string? Confirm);

/// <summary>Result is removed, notPlus, notFound or failed; Error explains failed, or a removed book that could not be deleted locally.</summary>
public sealed record RemoveFromAudibleItemDto(string Asin, string Result, string? Error = null);

/// <summary>One item per distinct ASIN, in request order.</summary>
public sealed record RemoveFromAudibleDto(IReadOnlyList<RemoveFromAudibleItemDto> Results);

/// <summary>Body of <c>POST /api/library/inactive-scan</c>; Accounts are account ids (default: every account with library scan on).</summary>
public sealed record InactiveScanRequest(IReadOnlyList<string>? Accounts);

public sealed record InactiveBookDto(string Asin, string Title, IReadOnlyList<string> Authors, string Account);

/// <summary>State is idle, running, cancelling, completed, cancelled or failed. Total counts the books compared; Scanned is set once the Audible scan has finished. Results is null until completed, and in events.</summary>
public sealed record InactiveScanDto(string State, int Total, int? Scanned, IReadOnlyList<InactiveBookDto>? Results, string? Error, DateTimeOffset? StartedAt, DateTimeOffset? FinishedAt);

/// <summary>One thing the daemon did, as the status page's activity feed shows it. Kind is daemon, scan, liberate, book, account or queue.</summary>
public sealed record ActivityEntryDto(long Id, DateTimeOffset At, string Kind, string Level, string Message);

/// <summary>How one account's latest scan went. Account is the nickname, or the masked login.</summary>
public sealed record AccountScanDto(string Account, string? Locale, bool Succeeded, bool NeedsLogin, DateTimeOffset? LastRun, DateTimeOffset? LastSuccess);

/// <summary>Body of <c>GET /api/activity</c>: when this process started, each account's latest scan, and the activity feed, newest first.</summary>
public sealed record ActivityDto(DateTimeOffset StartedAt, IReadOnlyList<AccountScanDto> Accounts, IReadOnlyList<ActivityEntryDto> Entries);

/// <summary>One line of the daemon's own log, redacted. Id grows by one per line kept.</summary>
public sealed record DaemonLogLineDto(long Id, DateTimeOffset At, string Level, string Message);

/// <summary>Body of <c>GET /api/logs</c>: lines oldest first. LastId is the newest line's id, for the next <c>after</c>; Dropped counts lines pushed out of the buffer.</summary>
public sealed record DaemonLogDto(long LastId, int Dropped, IReadOnlyList<DaemonLogLineDto> Lines);
