import type { NavigatorScreenParams } from "@react-navigation/native";
import type { TrainCategory, TrainStrokePreset, TrainViewProfile } from "../lib/train-taxonomy";

/** Real clubs use their server-issued slug as the id; no longer a fixed literal set. */
export type ClubId = string;

export type CoachId = "steve" | "carlos" | "slama";

/** A player's profile opened from a leaderboard or ranking row (Progress stack or main stack). */
export type LeaderboardPlayerParams = {
  userId: string;
  name: string;
  image: string | null;
  areaLocation: string | null;
  totalXp: number;
  rank: number;
  overallScore: number | null;
};

export type ProgressTabStackParamList = {
  ProgressMain: undefined;
  DailyQuest: undefined;
  AllAchievements: undefined;
  AchievementDetail: { achievementKey: string };
  Ranking: undefined;
  LeaderboardPlayer: LeaderboardPlayerParams;
};

export type YouTabStackParamList = {
  YouMain: undefined;
  CoachProfileSectionEdit: undefined;
  /** Current specialty keys, so the screen opens without a request. */
  CoachSpecialtiesEdit: { specialties: string[] };
  /** Coach You tab: first step of the create / complete coach profile flow. */
  CoachCreateProfileIntro: undefined;
  /** Coach create-profile wizard step 1 / 5. */
  CoachCreateProfileBasicInfo: undefined;
  /** Coach create-profile wizard step 2 / 5. */
  CoachCreateProfileAbout: undefined;
  /** Coach create-profile wizard step 3 / 5. */
  CoachCreateProfileMedia: undefined;
  /** Coach create-profile wizard step 4 / 5. */
  CoachCreateProfileAvailability: undefined;
  CoachCreateProfileReview: undefined;
  /** Completed coach You-tab: Photos & Videos gallery with All / Videos / Photos tabs. */
  CoachYouMedia: {
    name?: string;
    location?: string;
    imageUri?: string | null;
    items?: {
      id: string;
      kind: "video" | "photo";
      uri: string;
      thumbUri?: string | null;
      durationSec?: number | null;
    }[];
  };
  /** DEV / preview: player-facing coach profile layout (Follow / Message / Book). */
  CoachPublicProfile: {
    name?: string;
    location?: string;
    imageUri?: string | null;
  };
};

/** My Coach tab: list + per-student chat (keeps bottom tab bar visible on chat). */
export type FriendChatParams = {
  peerUserId: string;
  peerName: string;
  peerLocation?: string;
  peerImageUri?: string | null;
};

export type CoachStudentChatParams = {
  peerUserId: string;
  peerName: string;
  peerLocation: string;
  actualScore: number;
  lastScore: number;
  peerImageUri?: string | null;
  pendingCoachReviewId?: string | null;
  /** When true, show the “New video” strip under the name (matches My Coach row noti). */
  showNewVideoBadge?: boolean;
  /** Unread coach ↔ student chat, used for the profile message icon. */
  hasUnreadMessage?: boolean;
  /**
   * Who the peer is relative to the viewer. `student` (default) = coach viewing a
   * student. `coach` = student viewing their coach (opened from the coach page).
   */
  peerRole?: "coach" | "student";
};

/** Coach send keeps today's upload. Self-analyze returns the tags to AI Coach. */
export type ShotStepperFlow = "coach-send" | "self-analyze" | "coach-playlist";

export type UserShotDeclaration = {
  category: TrainCategory;
  strokePreset: TrainStrokePreset;
  shotLabel: string;
  skillLevel: string;
  viewId: TrainViewProfile;
};

/** AI Coach analysis menu groups. Lobs and serves reuse an existing train category. */
export type AnalysisCoreGroup = "net_play" | "groundstrokes" | "lobs" | "overheads" | "serves";

export type StudentShotCategoryParams = Partial<CoachStudentChatParams> & {
  flow?: ShotStepperFlow;
};

export type StudentShotSelectParams = StudentShotCategoryParams & {
  category: TrainCategory;
  /** Set on the AI Coach analysis menu so lobs and serves are not the full category. */
  coreGroup?: AnalysisCoreGroup;
};

export type StudentReviewTagParams = StudentShotSelectParams & {
  labelKey: string;
  labelLine2Key?: string;
  strokePreset: TrainStrokePreset;
};

export type CoachStudentUploadParams = CoachStudentChatParams & {
  shotTitle: string;
  videoPath: string;
  analysisId: string | null;
  /** Coach review opened by the pencil icon. */
  reviewId?: string | null;
  /** Score for this shot, shown in the student tile ring. */
  shotScore?: number | null;
  /** Score of the student's previous shot, when there is one. */
  shotLastScore?: number | null;
};

export type MyCoachTabStackParamList = {
  MyCoachMain: undefined;
  /** Coach playlist — opened from My Students (not a bottom tab). */
  CoachPlaylist: undefined;
  StudentProfile: CoachStudentChatParams;
  /** Coach view of one student upload: raw clip + the same Action Plan the student saw. */
  CoachStudentUpload: CoachStudentUploadParams;
  StudentShotCategory: StudentShotCategoryParams;
  StudentShotSelect: StudentShotSelectParams;
  StudentReviewTag: StudentReviewTagParams;
  CoachStudentChat: CoachStudentChatParams;
};

/** AI Coach tab: analysis screen plus the shot stepper, under the shared header. */
export type AICoachMainParams = {
  userShot?: UserShotDeclaration;
  declaredAt?: number;
  /** Coach Review page: start the send-to-coach upload flow. */
  startCoachUpload?: number;
};

export type StudentCoachReviewsParams = {
  coachId?: string;
  coachName?: string;
  coachImageUri?: string | null;
};

export type AICoachTabStackParamList = {
  AICoachMain: AICoachMainParams | undefined;
  StudentShotCategory: StudentShotCategoryParams;
  StudentShotSelect: StudentShotSelectParams;
  StudentReviewTag: StudentReviewTagParams;
  /** Student: videos sent to their coach, with revisions and comments. */
  StudentCoachReviews: StudentCoachReviewsParams | undefined;
};

export type MainTabParamList = {
  AICoach: NavigatorScreenParams<AICoachTabStackParamList> | undefined;
  Playlist: undefined;
  MyCoach: NavigatorScreenParams<MyCoachTabStackParamList>;
  Activities: { openAnalysisId?: string } | undefined;
  /** Opens the coach assistant overlay; the tab press is intercepted and never navigates. */
  Assistant: undefined;
  Progress: NavigatorScreenParams<ProgressTabStackParamList>;
  You: NavigatorScreenParams<YouTabStackParamList>;
};

export type MainStackParamList = {
  Main: NavigatorScreenParams<MainTabParamList> | undefined;
  /** Full-screen modal (friends / coaches / clubs search) from header on You, Progress, Activities. */
  InviteSearch:
    | {
        friendsView?: "mine" | "requests";
        /** Set by the request detail screen after it accepts or declines (shown on return). */
        acceptedRequestId?: string;
        removedRequestId?: string;
      }
    | undefined;
  /** Incoming friend request: the sender's profile with Decline / Accept Request. */
  FriendRequestDetail: { requestId: string };
  ClubDetail: { clubId: ClubId };
  /** A player's profile from Friends › Ranking (on top of the People screen). */
  LeaderboardPlayer: LeaderboardPlayerParams;
  /** Side-by-side score compare (friend spill / My Friends). */
  FriendCompare: {
    friendUserId: string;
    friendName: string;
    friendImageUri: string | null;
    friendAreaLocation: string | null;
  };
  /** Discover people to follow / friend (from friends spill plus). */
  DiscoverPeople: undefined;
  /** Coach-style public profile for a non-coach player. */
  PlayerProfile: {
    userId: string;
    name?: string;
    imageUri?: string | null;
    areaLocation?: string | null;
  };
  /** Country page from Friends › Ranking › Country: stats, top players, clubs, about. */
  CountryRanking: { code: string; name?: string };
  CoachDetail: { coachId: CoachId | string; coachName?: string; coachImageUri?: string | null };
  /** Student-facing coach star ratings / reviews list (opened from coach profile stars). */
  CoachReviews: {
    coachId: string;
    coachName?: string;
    coachImageUri?: string | null;
    averageRating?: number | null;
    reviewCount?: number;
  };
  /** Write / update a star review for a coach (opened from Reviews → Write a Review). */
  CoachWriteReview: {
    coachId: string;
    coachName?: string;
    coachImageUri?: string | null;
  };
  /** Success confirmation after submitting a coach profile review. */
  CoachReviewSubmitted: {
    coachId: string;
    coachName?: string;
    coachImageUri?: string | null;
    clubLabel?: string | null;
    trainedAt?: string | null;
  };
  /** Student ↔ coach private chat (opened from the coach page's Message badge). */
  CoachStudentChat: CoachStudentChatParams;
  /** Accepted friends only (opened from a player's public profile). */
  FriendChat: FriendChatParams;
  AdminHub: undefined;
  AdminTrain: undefined;
  AdminFalLora: undefined;
  AdminAccuracy: undefined;
  AdminRetrievalBench: undefined;
  ProfileSettings: undefined;
  /** Player settings → Photos & Videos gallery manager. */
  PlayerProfileMedia: undefined;
  ProSubscription: undefined;
  Notifications: undefined;
  /** Coach: search users, add coach_student or club_member (see server schema). */
  CoachAddPeople: undefined;
  /** Coach: pause video, add feedback + marks, submit review. */
  CoachReviewEditor: { reviewId: string };
  /** Student: view coach-reviewed video + marks (read-only). */
  StudentCoachReview: { reviewId: string; notificationId?: string };
  /** Student: play a video a coach sent directly. */
  StudentSentVideo: { sentVideoId: string; notificationId?: string };
  /** Coach: one of their playlist videos, with an editable difficulty. */
  CoachPlaylistVideo: { videoId: string };
  /** Admin hub: browse members by coach/student role (same card style as hub). */
  AdminMembers: { filter: "all" | "coach" | "student" };
};
