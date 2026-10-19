import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../theme.dart';
import 'login_screen.dart';

/// Create an account: name + phone -> mock OTP -> verify (signs in on success).
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _name = TextEditingController();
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
    _name.dispose();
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
      await context.read<AuthService>().verifyOtp(
            _phone.text.trim(),
            _code.text.trim(),
            name: _name.text.trim(),
          );
      // Auth state change bubbles up to _Root which shows the main shell.
      // This screen was pushed onto the Navigator, so pop back to the root
      // route to reveal MainShell instead of staying on the register page.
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
      appBar: AppBar(title: const Text('Create an account')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 8),
              const Text(
                'Join LineFree',
                style: TextStyle(
                  fontSize: 24,
                  fontWeight: FontWeight.w800,
                  color: LFColors.ink,
                ),
              ),
              const SizedBox(height: 4),
              const Text(
                'Skip the line at your favorite spots.',
                style: TextStyle(color: LFColors.slate),
              ),
              const SizedBox(height: 28),

              const _FieldLabel('Full name'),
              TextField(
                controller: _name,
                enabled: !_otpSent,
                textCapitalization: TextCapitalization.words,
                decoration: const InputDecoration(hintText: 'e.g. Sarah Santos'),
              ),
              const SizedBox(height: 16),

              const _FieldLabel('Phone number'),
              TextField(
                controller: _phone,
                enabled: !_otpSent,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(hintText: '+63 917 000 0000'),
              ),

              if (_otpSent) ...[
                const SizedBox(height: 16),
                const _FieldLabel('Verification code'),
                TextField(
                  controller: _code,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(
                    hintText: '6-digit code',
                    helperText: _devCode != null
                        ? 'Demo code: $_devCode'
                        : 'Enter the 6-digit code sent to your phone',
                  ),
                ),
              ],

              if (_error != null) ...[
                const SizedBox(height: 14),
                Text(_error!, style: const TextStyle(color: LFColors.danger)),
              ],

              const SizedBox(height: 24),
              FilledButton(
                onPressed: _busy ? null : (_otpSent ? _verify : _sendCode),
                child: Text(
                  _busy
                      ? 'Please wait…'
                      : _otpSent
                          ? 'Verify & continue'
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
                  child: const Text('Edit details'),
                ),
              const SizedBox(height: 8),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Text(
                    'Already have an account? ',
                    style: TextStyle(color: LFColors.slate),
                  ),
                  GestureDetector(
                    onTap: () => Navigator.of(context).pushReplacement(
                      MaterialPageRoute(builder: (_) => const LoginScreen()),
                    ),
                    child: const Text(
                      'Log in',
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
        style: const TextStyle(
          fontWeight: FontWeight.w600,
          color: LFColors.ink,
        ),
      ),
    );
  }
}
