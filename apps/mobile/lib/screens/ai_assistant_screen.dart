import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../api_client.dart';
import '../auth_service.dart';
import '../theme.dart';
import '../widgets.dart';

class _Msg {
  final String role; // 'user' | 'assistant'
  final String content;
  final List<_Suggestion> suggestions;
  _Msg(this.role, this.content, {this.suggestions = const []});
}

class _Suggestion {
  final String id;
  final String name;
  final String category;
  final double rating;
  _Suggestion(this.id, this.name, this.category, this.rating);
}

/// AI Assistant tab: chat with the backend /ai/chat (OpenAI tool-calling).
class AiAssistantScreen extends StatefulWidget {
  const AiAssistantScreen({super.key});

  @override
  State<AiAssistantScreen> createState() => _AiAssistantScreenState();
}

class _AiAssistantScreenState extends State<AiAssistantScreen> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  final List<_Msg> _messages = [];
  bool _sending = false;
  int? _actionsUsed;
  int? _actionLimit; // null = unlimited

  @override
  void dispose() {
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final text = _input.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() {
      _messages.add(_Msg('user', text));
      _sending = true;
      _input.clear();
    });
    _scrollToEnd();

    // Build short history (exclude the just-added user msg; server re-appends it).
    final history = _messages
        .where((m) => m.role == 'user' || m.role == 'assistant')
        .map((m) => {'role': m.role, 'content': m.content})
        .toList();
    history.removeLast();

    try {
      final res = await context.read<AuthService>().api.post('/ai/chat', {
        'message': text,
        'history': history.length > 8
            ? history.sublist(history.length - 8)
            : history,
      });
      final map = (res as Map).cast<String, dynamic>();
      final suggestions = ((map['suggestions'] as List?) ?? [])
          .map((s) {
            final m = (s as Map).cast<String, dynamic>();
            return _Suggestion(
              m['id'] as String,
              m['name'] as String,
              (m['category'] ?? '') as String,
              ((m['rating'] ?? 0) as num).toDouble(),
            );
          })
          .toList();
      if (!mounted) return;
      setState(() {
        _messages.add(_Msg(
          'assistant',
          (map['reply'] ?? '') as String,
          suggestions: suggestions,
        ));
        _actionsUsed = map['actionsUsed'] as int?;
        _actionLimit = map['actionLimit'] as int?;
        _sending = false;
      });
      _scrollToEnd();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _messages.add(_Msg('assistant', e.message));
        _sending = false;
      });
      _scrollToEnd();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _messages.add(_Msg(
            'assistant', 'Something went wrong. Please try again.'));
        _sending = false;
      });
    }
  }

  void _scrollToEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.animateTo(
          _scroll.position.maxScrollExtent + 120,
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOut,
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: Row(
          children: [
            Container(
              width: 36,
              height: 36,
              decoration: const BoxDecoration(
                color: Color(0xFFE6F6F3),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.auto_awesome, color: LFColors.teal, size: 20),
            ),
            const SizedBox(width: 10),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: const [
                Text('AI Assistant',
                    style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w800,
                        color: LFColors.ink)),
                Text('Online & ready',
                    style: TextStyle(fontSize: 12, color: LFColors.success)),
              ],
            ),
          ],
        ),
        actions: [
          if (_actionsUsed != null)
            Center(
              child: Padding(
                padding: const EdgeInsets.only(right: 16),
                child: Text(
                  _actionLimit == null
                      ? 'Unlimited'
                      : '${(_actionLimit! - _actionsUsed!).clamp(0, _actionLimit!)} actions left',
                  style: const TextStyle(fontSize: 12, color: LFColors.slate),
                ),
              ),
            ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: _messages.isEmpty
                ? _emptyState()
                : ListView.builder(
                    controller: _scroll,
                    padding: const EdgeInsets.all(16),
                    itemCount: _messages.length,
                    itemBuilder: (_, i) => _bubble(_messages[i]),
                  ),
          ),
          _inputBar(),
        ],
      ),
    );
  }

  Widget _emptyState() {
    final prompts = [
      'What restaurants near me have the shortest wait?',
      'Find me an available salon right now',
      'Join the shortest clinic queue',
    ];
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const SizedBox(height: 20),
        const Icon(Icons.auto_awesome, size: 44, color: LFColors.teal),
        const SizedBox(height: 12),
        const Center(
          child: Text(
            'Ask me anything about queues & reservations',
            textAlign: TextAlign.center,
            style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w700,
                color: LFColors.ink),
          ),
        ),
        const SizedBox(height: 20),
        ...prompts.map(
          (p) => Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: LFCard(
              onTap: () {
                _input.text = p;
                _send();
              },
              padding:
                  const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              child: Row(
                children: [
                  const Icon(Icons.chat_bubble_outline,
                      size: 18, color: LFColors.teal),
                  const SizedBox(width: 10),
                  Expanded(child: Text(p)),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _bubble(_Msg m) {
    final isUser = m.role == 'user';
    return Column(
      crossAxisAlignment:
          isUser ? CrossAxisAlignment.end : CrossAxisAlignment.start,
      children: [
        Container(
          margin: const EdgeInsets.only(bottom: 8),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          constraints: BoxConstraints(
            maxWidth: MediaQuery.of(context).size.width * 0.78,
          ),
          decoration: BoxDecoration(
            color: isUser ? const Color(0xFF2E6BE6) : Colors.white,
            borderRadius: BorderRadius.circular(14),
            border: isUser ? null : Border.all(color: LFColors.border),
          ),
          child: Text(
            m.content,
            style: TextStyle(
              color: isUser ? Colors.white : LFColors.ink,
              height: 1.4,
            ),
          ),
        ),
        ...m.suggestions.map(
          (s) => Container(
            margin: const EdgeInsets.only(bottom: 8),
            width: MediaQuery.of(context).size.width * 0.78,
            child: LFCard(
              padding:
                  const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              child: Row(
                children: [
                  Container(
                    width: 38,
                    height: 38,
                    decoration: const BoxDecoration(
                      color: Color(0xFFE6F6F3),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(categoryIcon(s.category),
                        color: LFColors.teal, size: 20),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(s.name,
                            style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                color: LFColors.ink)),
                        Text('${s.category} · ${s.rating.toStringAsFixed(1)}★',
                            style: const TextStyle(
                                fontSize: 12, color: LFColors.slate)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _inputBar() {
    return SafeArea(
      top: false,
      child: Container(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
        decoration: const BoxDecoration(
          color: Colors.white,
          border: Border(top: BorderSide(color: LFColors.border)),
        ),
        child: Row(
          children: [
            Expanded(
              child: TextField(
                controller: _input,
                minLines: 1,
                maxLines: 4,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => _send(),
                decoration: const InputDecoration(
                  hintText: 'Ask me anything about queues & reservations...',
                  contentPadding:
                      EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                ),
              ),
            ),
            const SizedBox(width: 8),
            Material(
              color: LFColors.teal,
              shape: const CircleBorder(),
              child: InkWell(
                customBorder: const CircleBorder(),
                onTap: _sending ? null : _send,
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: _sending
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                              strokeWidth: 2, color: Colors.white),
                        )
                      : const Icon(Icons.send_rounded,
                          color: Colors.white, size: 20),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
