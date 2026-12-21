// Small palette-indexed sprites, independent of the terrain's cube projections.
const sprites={
  chop:['','','     ......','   ..wwwwww..','  .ww+++++++w.',' .w+++oo+++++.',' .+++o++o++oo.',' .++o++++oo+o.',' .++++++o++o.',' .w+++oo++o.','  .w++++oo.','   .wooo..','    ....'],
  cutlet:['','        ....','       .w+++.','     ..w++++o.','    .ww++xx+o.','   .w+++xg++o.','   .+++++++o.','    .+++ooo.','    .xoo...','   .xx..',' ...x.',' .xx.','  .xx.','   ..'],
  haunch:['','         ..','        .xx.','       .xx..','     ...x.','    .ww++.','  ..w++++o.',' .w++++++o.',' .++oo+++o.',' .+++++oo.',' .woooo..',' .x....',' .xx.','  ..'],
  guard:['      gg','    ggwwgg','  ggww+++ogg',' ggww++++oogg',' gww++xx++oog',' gw++xxxx+oog',' g+++xxxx+oog',' go+++xx++oog',' go+++++++oog','  go++++ooog','   goooooog','    goooog','     goog','      gg'],
  flour:['','    ......','    .ww++.','     .gg.','    .hhho.','   .w+++++.','  .w+++++++.',' .w++ghgh+++.',' .w+++hg++++.',' .+++ghgh+++.',' .oo++h+++oo.','  .oooooo...','   ......'],
  pie:['','','','    ......','  ..++++++..',' .+h+w+h+w++.','.+w+h+w+h+w++.','.++w+h+w+h+++.','.hhhhhhhhhhhh.',' .++++++++++.','  .oooooooo.','   ........'],
  bowl:['','','','    +++ ++','  ++wwh+++o+',' +w+gh++o+g++','.+h+++g++wh++.','.wwwwwwwwwwww.',' .hhhhhhhhhho.',' .hggggggggo.','  .hhhhhhho.','   .oooooo.','    ......'],
  jar:['','    ......','   .gggggg.','   .hhhhhh.','  .wwwwwwww.',' .w++++++++o.',' .w+++++++oo.',' .wwwxxxxxxo.',' .wxxo++oxxo.',' .wxxx++xxxo.',' .w++++++++o.',' .oooooooooo.','  ..........'],
  slice:['','','  ..........',' .hggggggggh.','.hgxxxxxxxxgh.','.hxxxxxxxxxxh.',' .++++++++++.',' .w++++++++o.',' .oooooooooo.',' .gxxxxxxxxg.',' .hggggggggh.','  ..........'],
  crisp:['','','    ......','   .w+++++.','  .ww++oh++.',' .w+oh++++++.',' .+++++gh++o.',' .++gh++++oo.',' .+++++oh++o.','  .++o+++oo.','   .oooooo.','    ......'],
  sword:['           .++','          .+w+','         .+w++','        .+w++.','       .+w++.','  oo  .+w++.','  go .+w++.','  .go+w++.','   .g+++.','    .xg.','   .ho.gg','  .ho .oog',' .ho    oo',' og',' oo'],
  pick:['  .......','  +++++++..','    ......++.','        .w+++','        .x+++.', '       oh.+.++','      oh. ..++','     oh.   .++','    oh.     .+','   oh.       .','  oh.',' gh.',' og',' o'],
  axe:['     .....','    .ww+++..','   .w+++++++.','   .++++++x+.','   .++...+x+.','    ..  oh.+.','       oh. .+.','      oh.   .','     oh.','    oh.','   oh.','  gh.','  oo'],
  spade:['         ....','        .ww++.','       .w++++.','      .w+++++.','      .+++++.','      .++++.','      .x++.','     oh...','    oh.','   oh.',' .gh.','o..g','oggo',' oo'],
  head:['','    ......','  ..ww++++..',' .ww++++++++.',' .w++++x++++.',' .++++xxx+++.',' .gggggxgggg.',' .++......++.',' .++.    .++.',' .++.    .++.',' .++.    .++.','  ..      ..'],
  body:['  ...    ...',' .w++.  .+++.','.ww++o..o++++.','.w++++gg+++++.','.+++w+++++++..','...++++++++...','  .+++x++++.','  .++xxx+++.','  .+++x++++.','  .o++++++o.','  .gggggggg.','  ..........'],
  legs:['  ..........','  .ggggxggg.','  .w+++++++.','  .w+++++++.','  .w+++++++.','  .+++..+++.','  .+++..+++.','  .+++..+++.','  .+x+..+x+.','  .+++..+++.','  .+++..+++.','  .ooo..ooo.','  ....  ....'],
  feet:['','','  ....  ....','  .w+.  .w+.','  .w+.  .w+.','  .++.  .++.',' .ggg. .ggg.','.w+++. .w+++.','.++++. .++++.','.oooo. .oooo.','...... ......'],
  bar:['','','      .......','     .wwwwww+.','    .ww++++++.','   .w+++++++..','  .++++++++oo.',' .wwwwwww.oo.',' .+++++++.o.',' .ooooooo..','  .......'],
  gem:['','     ....','    .ww++.','   .www+++.','  .ww+++++o.','  .w++++++o.','  .ww++++oo.','  .++++++oo.','   .++++oo.','    .++oo.','     .oo.','      ..'],
  thread:['','    .....','   .w++++.','  .+.....+.','  .+.   .+.','  .ww+++. +.',' .w+..+++. .',' .++. ...+..',' .+++.  .+.',' .w++...++.','  .w+++++.','   ......'],
  cloth:['','   ..........','  .wwwwwwwww.',' .w+++++++++.',' .+++++oo+++.',' .+++++oo+++.',' .+++++oo+++.',' .+++++oo+++.',' .++++++++++.',' .ooooooooo.',' .www+++++.','  ........']
}
export function paintItem(role,color,px,shade){
  const rows=sprites[role]
  if(!rows)return false
  const colors={'.':'#30303f',w:shade(color,1.32),'+':color,o:shade(color,.62),h:'#a96136',g:'#edba50',x:'#ffefb3'}
  for(const [y,line] of rows.entries())for(const [x,ch] of [...line].entries())if(ch!==' ')px(x+1,y+1,colors[ch])
  return true
}
