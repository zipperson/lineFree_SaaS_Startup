import 'package:flutter/material.dart';
import '../theme.dart';
import 'register_screen.dart';
import 'login_screen.dart';
import 'legal_screen.dart';

/// First-run landing: brand + "Create an account" / "Log in".
class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            children: [
              const Spacer(flex: 3),
              Image.asset('assets/logo.png', width: 96, height: 96),
              const SizedBox(height: 20),
              const Text(
                'Welcome to LineFree',
                style: TextStyle(
                  fontSize: 28,
                  fontWeight: FontWeight.w800,
                  color: LFColors.ink,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                '“Queue, Notify, Enjoy”',
                style: TextStyle(fontSize: 15, color: LFColors.slate),
              ),
              const Spacer(flex: 3),
              FilledButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const RegisterScreen()),
                ),
                child: const Text('Create an account'),
              ),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const LoginScreen()),
                ),
                child: const Text('Log in'),
              ),
              const SizedBox(height: 20),
              _LegalFooter(),
              const SizedBox(height: 8),
            ],
          ),
        ),
      ),
    );
  }
}

class _LegalFooter extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Wrap(
      alignment: WrapAlignment.center,
      children: [
        const Text(
          'By continuing, you agree to our ',
          style: TextStyle(color: LFColors.slate, fontSize: 12),
        ),
        _link(context, 'Terms', LegalDoc.terms),
        const Text(' and ', style: TextStyle(color: LFColors.slate, fontSize: 12)),
        _link(context, 'Privacy Policy', LegalDoc.privacy),
        const Text('.', style: TextStyle(color: LFColors.slate, fontSize: 12)),
      ],
    );
  }

  Widget _link(BuildContext context, String label, LegalDoc doc) {
    return GestureDetector(
      onTap: () => Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => LegalScreen(doc: doc)),
      ),
      child: Text(
        label,
        style: const TextStyle(
          color: LFColors.teal,
          fontSize: 12,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}
