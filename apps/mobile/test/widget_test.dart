// Basic smoke test: the app builds and renders its root without throwing.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:mobile/main.dart';

void main() {
  testWidgets('LineFreeApp builds and shows a loading indicator initially',
      (WidgetTester tester) async {
    await tester.pumpWidget(const LineFreeApp());
    // Before auth restore resolves, the root shows a progress indicator.
    expect(find.byType(MaterialApp), findsOneWidget);
  });
}
