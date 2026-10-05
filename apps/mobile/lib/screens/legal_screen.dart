import 'package:flutter/material.dart';
import '../legal_content.dart';
import '../theme.dart';

enum LegalDoc { privacy, terms, data }

/// Renders a single legal/data document.
class LegalScreen extends StatelessWidget {
  final LegalDoc doc;
  const LegalScreen({super.key, required this.doc});

  String get _title => switch (doc) {
        LegalDoc.privacy => 'Privacy Policy',
        LegalDoc.terms => 'Terms of Service',
        LegalDoc.data => 'How Your Data Is Stored',
      };

  String get _body => switch (doc) {
        LegalDoc.privacy => kPrivacyPolicy,
        LegalDoc.terms => kTermsOfService,
        LegalDoc.data => kDataStorage,
      };

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(_title)),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                _title,
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.w800,
                  color: LFColors.ink,
                ),
              ),
              const SizedBox(height: 4),
              const Text(
                kDataUpdated,
                style: TextStyle(color: LFColors.slate, fontSize: 12),
              ),
              const SizedBox(height: 16),
              Text(
                _body,
                style: const TextStyle(
                  color: LFColors.ink,
                  fontSize: 14,
                  height: 1.6,
                ),
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }
}
