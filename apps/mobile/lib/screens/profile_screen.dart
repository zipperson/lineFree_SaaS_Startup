import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../auth_service.dart';
import '../settings_service.dart';
import '../theme.dart';
import '../widgets.dart';
import 'legal_screen.dart';
import 'activity_screen.dart';

/// Profile tab: account summary, accessibility settings, legal links, sign out.
class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthService>();
    final settings = context.watch<SettingsService>();
    final name = auth.customer?.name ?? 'LineFree Customer';
    final phone = auth.customer?.phone ?? '';

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
        children: [
          // Grab-style header
          Row(
            children: [
              const Icon(Icons.person_rounded, color: LFColors.teal, size: 18),
              const SizedBox(width: 4),
              Text(
                'ACCOUNT',
                style: TextStyle(
                  color: LFColors.subtle(context),
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.6,
                ),
              ),
            ],
          ),
          const SizedBox(height: 2),
          Text(
            'Profile',
            style: TextStyle(
              fontSize: 24,
              fontWeight: FontWeight.w800,
              letterSpacing: -0.4,
              color: LFColors.text(context),
            ),
          ),
          const SizedBox(height: 16),

          // Account header
          Entrance(
            index: 0,
            child: LFCard(
            child: Row(
              children: [
                CircleAvatar(
                  radius: 28,
                  backgroundColor: const Color(0xFFE6F6F3),
                  child: Text(
                    name.isNotEmpty ? name[0].toUpperCase() : '?',
                    style: const TextStyle(
                      color: LFColors.teal,
                      fontWeight: FontWeight.w800,
                      fontSize: 22,
                    ),
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(name,
                          style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w800,
                              color: LFColors.text(context))),
                      if (phone.isNotEmpty)
                        Text(phone,
                            style: TextStyle(color: LFColors.subtle(context))),
                    ],
                  ),
                ),
              ],
            ),
          ),
          ),
          const SizedBox(height: 20),

          _groupLabel(context, 'ACTIVITY'),
          Entrance(
            index: 1,
            child: LFCard(
            padding: EdgeInsets.zero,
            child: _tile(
              context,
              icon: Icons.receipt_long_outlined,
              title: 'My Activity',
              subtitle: 'Tickets and reservation history',
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const ActivityScreen()),
              ),
            ),
          ),
          ),
          const SizedBox(height: 20),

          _groupLabel(context, 'APPEARANCE'),
          Entrance(
            index: 2,
            child: LFCard(
            padding: EdgeInsets.zero,
            child: SwitchListTile(
              value: settings.isDark,
              onChanged: settings.setDarkMode,
              activeThumbColor: LFColors.teal,
              title: const Text('Dark mode'),
              subtitle: const Text('Use a dark theme throughout the app'),
              secondary: Icon(
                settings.isDark
                    ? Icons.dark_mode_rounded
                    : Icons.light_mode_rounded,
              ),
            ),
          ),
          ),
          const SizedBox(height: 20),

          _groupLabel(context, 'ACCESSIBILITY'),
          Entrance(
            index: 3,
            child: LFCard(
            padding: EdgeInsets.zero,
            child: Column(
              children: [
                SwitchListTile(
                  value: settings.dyslexiaFont,
                  onChanged: settings.setDyslexiaFont,
                  activeThumbColor: LFColors.teal,
                  title: const Text('Dyslexia-friendly font'),
                  subtitle: const Text(
                      'Wider spacing and a more legible typeface'),
                  secondary: const Icon(Icons.text_fields_rounded),
                ),
                const Divider(height: 1),
                SwitchListTile(
                  value: settings.highContrast,
                  onChanged: settings.setHighContrast,
                  activeThumbColor: LFColors.teal,
                  title: const Text('Higher contrast text'),
                  subtitle: const Text('Darken text for better readability'),
                  secondary: const Icon(Icons.contrast_rounded),
                ),
                const Divider(height: 1),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                  child: Row(
                    children: const [
                      Icon(Icons.format_size_rounded, color: LFColors.slate),
                      SizedBox(width: 12),
                      Text('Text size',
                          style: TextStyle(fontWeight: FontWeight.w600)),
                    ],
                  ),
                ),
                Slider(
                  value: settings.textScale,
                  min: 0.8,
                  max: 1.6,
                  divisions: 8,
                  activeColor: LFColors.teal,
                  label: '${(settings.textScale * 100).round()}%',
                  onChanged: settings.setTextScale,
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                  child: Text(
                    'Screen readers (TalkBack / VoiceOver) are fully supported — '
                    'enable them in your device settings.',
                    style:
                        TextStyle(fontSize: 12, color: LFColors.subtle(context)),
                  ),
                ),
              ],
            ),
          ),
          ),
          const SizedBox(height: 20),

          _groupLabel(context, 'LEGAL'),
          Entrance(
            index: 4,
            child: LFCard(
            padding: EdgeInsets.zero,
            child: Column(
              children: [
                _tile(
                  context,
                  icon: Icons.privacy_tip_outlined,
                  title: 'Privacy Policy',
                  onTap: () => _openLegal(context, LegalDoc.privacy),
                ),
                const Divider(height: 1),
                _tile(
                  context,
                  icon: Icons.description_outlined,
                  title: 'Terms of Service',
                  onTap: () => _openLegal(context, LegalDoc.terms),
                ),
                const Divider(height: 1),
                _tile(
                  context,
                  icon: Icons.storage_outlined,
                  title: 'How your data is stored',
                  onTap: () => _openLegal(context, LegalDoc.data),
                ),
              ],
            ),
          ),
          ),
          const SizedBox(height: 24),

          OutlinedButton.icon(
            onPressed: () => context.read<AuthService>().logout(),
            style: OutlinedButton.styleFrom(
              foregroundColor: LFColors.danger,
              side: const BorderSide(color: Color(0xFFFECDCA)),
            ),
            icon: const Icon(Icons.logout),
            label: const Text('Sign out'),
          ),
        ],
      ),
      ),
    );
  }

  void _openLegal(BuildContext context, LegalDoc doc) {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => LegalScreen(doc: doc)),
    );
  }

  Widget _groupLabel(BuildContext context, String text) => Padding(
        padding: const EdgeInsets.only(bottom: 8, left: 4),
        child: Text(
          text,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: LFColors.subtle(context),
            letterSpacing: 0.5,
          ),
        ),
      );

  Widget _tile(
    BuildContext context, {
    required IconData icon,
    required String title,
    String? subtitle,
    VoidCallback? onTap,
  }) {
    return ListTile(
      leading: Icon(icon, color: LFColors.subtle(context)),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
      subtitle: subtitle == null ? null : Text(subtitle),
      trailing: Icon(Icons.chevron_right, color: LFColors.subtle(context)),
      onTap: onTap,
    );
  }
}
