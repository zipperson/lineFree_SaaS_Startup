import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../theme.dart';
import 'register_screen.dart';
import 'legal_screen.dart';

// Matches the server OTP cooldown (OTP_REQUEST_COOLDOWN_SECONDS, default 100s).
const int kOtpResendSeconds = 100;

/// Log in with phone number + mock OTP code.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();

  bool _otpSent = false;
  bool _busy = false;
  String? _error;
  String? _devCode;

  // Resend cooldown so the user sees the wait instead of hitting the 429.
  int _resendSeconds = 0;
  Timer? _resendTimer;

  @override
  void dispose() {
    _resendTimer?.cancel();
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  void _startResendCooldown() {
    _resendTimer?.cancel();
    setState(() => _resendSeconds = kOtpResendSeconds);
    _resendTimer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) {
        t.cancel();
        return;
      }
      setState(() {
        if (_resendSeconds <= 1) {
          _resendSeconds = 0;
          t.cancel();
        } else {
          _resendSeconds--;
        }
      });
    });
  }

  Future<void> _sendCode() async {
    if (_phone.text.trim().isEmpty) {
      setState(() => _error = 'Please enter your phone number.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final code =
          await context.read<AuthService>().requestOtp(_phone.text.trim());
      setState(() {
        _otpSent = true;
        _devCode = code;
      });
      _startResendCooldown();
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } catch (e) {
      setState(() => _error = 'Could not send the code: $e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _resendCode() async {
    if (_resendSeconds > 0 || _busy) return;
    await _sendCode();
  }

  Future<void> _verify() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await context
          .read<AuthService>()
          .verifyOtp(_phone.text.trim(), _code.text.trim());
      // Sign-in flips AuthService.isLoggedIn, so _Root rebuilds to MainShell.
      // But this screen was pushed onto the Navigator, so pop back to the
      // root route to reveal it; otherwise the login page stays on top.
      if (mounted) {
        Navigator.of(context).popUntil((r) => r.isFirst);
      }
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } catch (e) {
      setState(() => _error = 'Verification failed: $e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Log into account')),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const SizedBox(height: 8),
                    const _FieldLabel('Phone number'),
                    TextField(
                      controller: _phone,
                      enabled: !_otpSent,
                      keyboardType: TextInputType.phone,
                      decoration:
                          const InputDecoration(hintText: '+63 917 000 0000'),
                    ),
                    if (_otpSent) ...[
                      const SizedBox(height: 16),
                      const _FieldLabel('Verification code'),
                      TextField(
                        controller: _code,
                        keyboardType: TextInputType.number,
                        decoration: InputDecoration(
                          hintText: 'Enter code',
                          helperText: _devCode != null
                              ? 'Demo code: $_devCode'
                              : 'Enter the 6-digit code sent to your phone',
                        ),
                      ),
                    ],
                    if (_error != null) ...[
                      const SizedBox(height: 14),
                      Text(_error!,
                          style: const TextStyle(color: LFColors.danger)),
                    ],
                    const SizedBox(height: 24),
                    FilledButton(
                      onPressed:
                          _busy ? null : (_otpSent ? _verify : _sendCode),
                      child: Text(
                        _busy
                            ? 'Please wait…'
                            : _otpSent
                                ? 'Log in'
                                : 'Send code',
                      ),
                    ),
                    if (_otpSent)
                      TextButton(
                        onPressed:
                            (_resendSeconds > 0 || _busy) ? null : _resendCode,
                        child: Text(
                          _resendSeconds > 0
                              ? 'Resend code in ${_resendSeconds}s'
                              : 'Resend code',
                        ),
                      ),
                    if (_otpSent && !_busy)
                      TextButton(
                        onPressed: () => setState(() {
                          _otpSent = false;
                          _error = null;
                          _resendTimer?.cancel();
                          _resendSeconds = 0;
                        }),
                        child: const Text('Use a different number'),
                      ),
                    const SizedBox(height: 8),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Text(
                          "Don't have an account? ",
                          style: TextStyle(color: LFColors.slate),
                        ),
                        GestureDetector(
                          onTap: () => Navigator.of(context).pushReplacement(
                            MaterialPageRoute(
                                builder: (_) => const RegisterScreen()),
                          ),
                          child: const Text(
                            'Sign up',
                            style: TextStyle(
                              color: LFColors.teal,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.only(bottom: 16, left: 24, right: 24),
              child: _LegalFooter(),
            ),
          ],
        ),
      ),
    );
  }
}

class _FieldLabel extends StatelessWidget {
  final String text;
  const _FieldLabel(this.text);
  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Text(
        text,
        style:
            const TextStyle(fontWeight: FontWeight.w600, color: LFColors.ink),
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
          'By using LineFree, you agree to the ',
          style: TextStyle(color: LFColors.slate, fontSize: 12),
        ),
        _link(context, 'Terms', LegalDoc.terms),
        const Text(' and ',
            style: TextStyle(color: LFColors.slate, fontSize: 12)),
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
