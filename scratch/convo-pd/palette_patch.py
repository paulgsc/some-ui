import sys
p='/home/user/some-ui/packages/some-styles/src/brand/host-role.ts'; s=open(p).read()
rep=[('''        light: "#ffcfc6",
        body: "#e4573f",
        shade: "#9c2b1e",
        feet: "#932a1f",
        arm: "#de5b46",
        glow: "#ff9f8b",
        rim: "#ffeae5",
      },
      accent: "#1f2f5c",''','''        light: "#fff0c2",
        body: "#d9b25a",
        shade: "#8f7334",
        feet: "#7a6229",
        arm: "#d4aa52",
        glow: "#ffe08a",
        rim: "#fff8e1",
      },
      accent: "#aa0000",'''),
('happy: { toward: "#fff1b8", amount: 0.24 }','happy: { toward: "#ffe07a", amount: 0.38 }'),
('ceremonious: { toward: "#ffd76a", amount: 0.22 }','ceremonious: { toward: "#ffc93c", amount: 0.5 }'),
('frustrated: { toward: "#e8553f", amount: 0.2 }','frustrated: { toward: "#e4573f", amount: 0.7 }'),
('''    toward: "#e0301e",
    amount: 0.4,''','''    toward: "#e0301e",
    amount: 0.82,''')]
for a,b in rep:
    assert a in s,a[:40]; s=s.replace(a,b)
open(p,'w').write(s); print('patched (session only)')
