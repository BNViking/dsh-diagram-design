// Client half: renders a ```diagram fence in the conversation as live SVG instead
// of a wall of markup. Registered as a language layer on the shipped fence slot,
// so it only ever touches fences tagged `diagram` and leaves every other block to
// the host renderer.
window.__ModuleLoader__.load({
  id: 'dsh-diagram-design',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    // The fence body comes from model output, so it is untrusted: anything that can
    // execute or fetch stays a code block instead of becoming markup.
    const UNSAFE = /<script|<foreignObject|\son[a-z]+\s*=|javascript:|<image[^>]+href\s*=\s*["']?(?!#)/i;

    function extractSvg(code) {
      const text = String(code ?? '');
      const start = text.indexOf('<svg');
      const end = text.lastIndexOf('</svg>');
      if (start === -1 || end === -1 || end < start) return null;
      const svg = text.slice(start, end + 6);
      return UNSAFE.test(svg) ? null : svg;
    }

    function DiagramFence(props) {
      const { code, streaming, meta, children } = props;
      const svg = React.useMemo(
        () => (streaming ? null : extractSvg(code)),
        [code, streaming],
      );
      // While the fence is still arriving, keep showing the host's code block.
      if (!svg) return children ?? null;

      const caption = typeof meta === 'string' && meta.trim() ? meta.trim() : 'Диаграмма';
      return h(
        'figure',
        {
          style: {
            margin: '0.75rem 0',
            padding: '0.75rem',
            border: '1px solid var(--dsh-border, rgba(128,128,128,0.25))',
            borderRadius: '8px',
            background: 'transparent',
            overflow: 'hidden',
          },
        },
        h(
          'figcaption',
          {
            style: {
              marginBottom: '0.5rem',
              font: '500 11px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace',
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              opacity: 0.6,
            },
          },
          caption,
        ),
        h('div', {
          style: { overflowX: 'auto' },
          dangerouslySetInnerHTML: { __html: svg },
        }),
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.chat.markdown.fence', () =>
          ctx.slots.register(
            {
              name: 'conversation.chat.markdown.fence',
              id: 'dsh-diagram-design/diagram-fence',
              key: 'diagram',
              order: 5,
            },
            DiagramFence,
          ),
        );
      },
    };
  },
});
