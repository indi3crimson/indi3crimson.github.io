import 'package:drift/drift.dart';
import 'package:drift/wasm.dart';
import 'package:flutter/material.dart';
import 'package:sqlite3/wasm.dart';

import 'app.dart';
import 'data/database.dart';

/// Browser demo: the real app on an in-memory database full of sample data.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final sqlite = await WasmSqlite3.loadFromUrl(Uri.parse('sqlite3.wasm'));
  sqlite.registerVirtualFileSystem(InMemoryFileSystem(), makeDefault: true);
  final db = AppDatabase(WasmDatabase.inMemory(sqlite));
  await _addSamples(db);
  runApp(LevelUpApp(db: db));
}

Future<void> _addSamples(AppDatabase db) async {
  final ids = {for (final p in await db.select(db.profiles).get()) p.kind: p.id};
  final now = DateTime.now();
  final sessions = <SessionsCompanion>[];
  void add(
    ProfileKind kind,
    int daysAgo,
    int hour,
    int minutes, {
    double? metres,
    int? steps,
    Sport? sport,
    MatchResult? result,
  }) {
    final start = DateTime(now.year, now.month, now.day - daysAgo, hour, 10);
    sessions.add(
      SessionsCompanion.insert(
        profileId: ids[kind]!,
        startedAt: start,
        endedAt: Value(start.add(Duration(minutes: minutes))),
        metres: Value(metres),
        steps: Value(steps),
        sport: Value(sport),
        result: Value(result),
      ),
    );
  }

  // From yesterday back, so today's quests are still open.
  for (var day = 1; day <= 56; day++) {
    final weekday = DateTime(now.year, now.month, now.day - day).weekday;
    final vary = day * 7 % 5;
    if (weekday case 1 || 3 || 6) {
      final metres = 3600.0 + vary * 420;
      add(
        ProfileKind.jogging, day, 6, 24 + vary * 3,
        metres: metres, steps: metres ~/ .8,
      );
    }
    if (weekday case 2 || 5 || 7) {
      add(ProfileKind.cycling, day, 19, 35 + vary * 5, metres: 9000.0 + vary * 1300);
    }
    if (weekday case 4 || 7) {
      add(
        ProfileKind.sports, day, 17, 60,
        sport: Sport.badminton,
        result: vary.isEven ? MatchResult.win : MatchResult.loss,
      );
    }
    if (weekday <= 5 && vary != 3) add(ProfileKind.office, day, 9, 500 + vary * 10);
  }
  await db.batch((b) => b.insertAll(db.sessions, sessions));
}
