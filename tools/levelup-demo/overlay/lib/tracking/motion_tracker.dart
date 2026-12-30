import '../data/database.dart';
import '../l10n/app_localizations.dart';
import '../profiles/profile_look.dart';
import 'motion_log.dart';

extension MotionNeeds on Profile {
  bool get wantsSteps => tracking == Tracking.steps;
  bool get wantsLocation =>
      kind == ProfileKind.jogging || kind == ProfileKind.cycling;
  bool get wantsMotion => wantsSteps || wantsLocation;

  double get maxSpeed => kind == ProfileKind.cycling ? 35 : 12;
}

/// Browser stand-in for the Android tracking service: time runs, but there are
/// no steps or GPS to read.
abstract final class MotionTracker {
  static Future<void> requestPermissions(Profile profile) async {}
  static Future<void> start(Profile p, Session s, AppLocalizations l) async {}
  static Future<void> startRun(
    Profile jogging,
    RoutineRun run,
    AppLocalizations l10n, {
    required bool reading,
  }) async {}
  static int runLogId(RoutineRun run) => run.jogSessionId ?? -run.id;
  static Future<void> setReading(bool on) async {}
  static Future<void> stop() async {}
  static Future<void> deleteLog(int sessionId) async {}

  static Future<MotionLog> read(
    Profile profile,
    int sessionId, {
    required double? stride,
    DateTime? until,
  }) async => MotionLog(
    maxSpeed: profile.maxSpeed,
    until: until,
    stride: stride ?? MotionLog.defaultStride,
  );

  static Stream<MotionLog> follow(
    Profile profile,
    int sessionId, {
    required double? stride,
  }) async* {
    final log = await read(profile, sessionId, stride: stride);
    while (true) {
      yield log;
      await Future<void>.delayed(const Duration(seconds: 1));
    }
  }
}
