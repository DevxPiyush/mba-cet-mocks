globalThis.examText = (() => {
  // These PDF extracts repeat previous questions and solutions before the current stem.
  function separateReading(q) {
    if (q.s !== "VA" || q.contextText || !q.prompt) return;
    const environmental = q.prompt.includes("The need for regulation to protect");
    const start = environmental ? "The need for regulation to protect" : "Much has been said about the mining";
    const end = environmental ? "away from real solutions." : "compared to the local rate.";
    const first = q.prompt.lastIndexOf(start);
    const last = q.prompt.indexOf(end, first);
    if (first < 0 || last < 0) return;
    const stem = q.prompt.slice(last + end.length).split(/\n\s*\n/).pop().trim();
    if (!stem || /Explanation:|Question No\./i.test(stem)) return;
    const breaks = environmental
      ? /\. (?=With the argument|This static view|Properly designed|Consider how|In addressing|This example|This static mind)/
      : /\. (?=As at February|Digiconomist|Manufacturers of|According to the UN|Zimbabwe could)/;
    q.contextText = q.prompt.slice(first, last + end.length).split(breaks).join(".\n\n");
    q.prompt = stem.replace(/ ([ABC]\. )/g, "\n$1");
  }

  // Allow only paired emphasis tags from the PDFs. Escape all other markup.
  function html(value) {
    return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
      .replace(/&lt;b&gt;([^<>]*?)&lt;\/b&gt;/gi, "<strong>$1</strong>")
      .replace(/&lt;u&gt;([^<>]*?)&lt;\/u&gt;/gi, "<u>$1</u>")
      .replace(/&lt;i&gt;([^<>]*?)&lt;\/i&gt;/gi, "<em>$1</em>");
  }

  // Restrict OCR joins to known broken words. Never join arbitrary number sequences.
  const brokenWord = /\b(fur ther|star t(?:s|ed|ing)?|inser ted|sor t|propor tional|nor th(?:ward)?|car tography|repor t(?:s|ed|ing)?|impor t(?:ed|ant|ance)?|unimpor tant|par t(?:s|icular(?:ly)?|iciple|ition|ner|icipate|icipation)?|pover ty|shor t(?:er|est)?|thir ty|exper ts?|desser t|aler t|ver tical|ar t(?:s|icles?)?|suppor t(?:s|ed|ing)?|cer tain(?:ly)?|thwar t|effor ts?|opp or tunity|por tion|spor ts|conver ted)\b/gi;

  function normalize(value) {
    return value
      .replace(/Prep4MBA · MBA-CET 20[0-9]{2}/gi, "")
      .replace(/^(?:MAH CET (?:Crash course|Mocks))\s*$/gim, "")
      .replace(/\s*source\s*[:–-]\s*(?:https?:\/\/|scroll\.in\/)\S+(?:\s+(?:inequality|fish-farming-introduced-study)\b)?/gi, "")
      .replace(/(?:https?:\/\/|www\.)\S+/gi, "")
      .replace(/\s*[\uE000-\uF8FF]?\s*VIDEO\s+SOLUTION\b\s*/gi, " ")
      .replace(/[\uE000-\uF8FF\u200B\u00AD]/g, "")
      .replace(/&(?:amp;)*#(?:x27|39);/gi, "'")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/?ul>|<\/li>/gi, "")
      .replace(/<li>/gi, "\n• ")
      .replace(/\bgiven be low\b/gi,"given below")
      .replace(/\b(quar t|wor th|proper ty|por tions|impor tance|cer tainly|adver tising|repor ters|separ ate|resor t|dis tor t|suppor ters|transpor t|apar t|oppor tunity|oppor tunities|coun tr y)\b/gi,w=>w.replaceAll(" ",""))
      .replace(/\becacious\b/g,"efficacious").replace(/\becacy\b/g,"efficacy")
      .replace(/\bdicult(y|ies)?\b/g,"difficult$1")
      .replace(/«(?=[a-z])/gi, "fi").replace(/¬(?=[a-z])/gi, "fl")
      .replace(/ﬁ/g, "fi").replace(/ﬀ/g, "ff").replace(/ba®ed/g, "baffled")
      .replace(/\b(in)?sucien(t|cy)\b/gi, (_,prefix,end)=>(prefix||"")+"sufficien"+end)
      .replace(/\b(four th|bir th|ear th|par ty|conver t|cour t|smar t|comfor t|hear t|deser t)\b/gi,w=>w.replace(" ",""))
      .replace(/\bpossible possible\b/gi,"possible")
      .replace(brokenWord, word=>word.replaceAll(" ", ""))
      .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  function explanation(value) {
    // Stop at known boundaries where the PDF extraction continues into other questions.
    return normalize(value.split(/\n(?:170\. Correct Answer: Option C – Adverse conditions|\(Questions 18 – 22\) : In the following|•\s+•\s+Question 2\b)/)[0])
      .replace(/^082919 84030, Pune .*?Aurangabad – 08796489499\.?$/gm, "")
      .replace(/^∘\s*$/gm, "")
      .replace(/^Explanation:[ \t]*/gim, "")
      .replace(/^\d+[.=]\s*SOLUTION\s*\[[A-E]\][ \t]*[–-]?[ \t]*/gim, "")
      .replace(/\\hr\b/g, "/hr")
      .replace(/\\(?:frac)\{([^{}]+)\}\{([^{}]+)\}/g, (_,a,b)=>
        [a,b].map(v=>/^[\w.]+$/.test(v)?v:'('+v+')').join('/'))
      .replace(/\\text\{([^{}]*)\}/g, "$1")
      .replace(/\\times\b/g, "×").replace(/\\implies\b/g, "⇒").replace(/\\neq\b/g, "≠")
      .replace(/\\[()[\]]|\$\$|\*\*/g, "")
      .replace(/\n{3,}/g, "\n\n").trim();
  }

  function clean(value) {
    return value.replace(/[ \t]+/g, " ").trim();
  }

  function passage(value) {
    return clean(value)
      .replace(/smoke\s+detectors should be installed/g, "smoke detectors should be installed")
      .replace(/^Direction: Read the given passage[^]*?some of these\.\s*/i, "")
      .replace(/\n(?=Specifically,|Because of the dead-air|When Bitcoin|For a start|Proponents of|Bitcoin\.it|Those who have remained)/g, "\n\n")
      .replace(/([^\n])\n(?!\n|[A-E][.)] |I{1,3}\. )/g, "$1 ")
      .replace(/\n{3,}/g, "\n\n").replace(/things : /g, "things.\n\n");
  }

  function prose(text) {
    return text.replace(/[ \t\u00a0]+/g," ")
      .replace(/ +([,;:!?])/g,"$1").replace(/ +\.(?=\s|$)/g,".")
      .replace(/\b([a-z]+) ([,.;])(?= |$)/gi,"$1$2");
  }

  function readingLayout(text) {
    let formatted = prose(text).replace(
      /^((?:directions?[^\n]{0,45}?\s*)?read (?:the |this )?(?:following |short |given )?(?:passage|paragraph|extract|text)\b[^\n]{0,175}?(?:questions? (?:that )?follows?|following questions?|questions? (?:given )?below|based on (?:it|the passage)|carefully(?=[.:]))[.:]?)\s+(?=[A-Z"“‘'])/i,
      (all,heading,offset,input) => /^and\b/i.test(input.slice(all.length)) ? all : heading+"\n\n"
    );
    // PDF line wraps inside prose are soft breaks, while explicit paragraphs and
    // lettered/numbered statement lists remain separated for readable structure.
    formatted = formatted
      .replace(/(chronologically ordered\??)\s+(?=A\.)/i,"$1\n\n")
      .replace(/([^\n])\n(?!\n)(?!(?:[A-E][.)]|[IVX]{1,4}[.)]|\d{1,2}[.)]|•)\s)/g,"$1 ");
    // Preserve the source paragraphs. Split long flattened prose at sentence boundaries.
    return formatted.split(/\n\s*\n/).map(block=>{
      if(block.length<750 || (block.match(/(?:^|\n)[A-E][.)]\s/g)||[]).length>=3) return block;
      const lines=[];
      let paragraph="";
      const sentences=[];
      for(const piece of block.split(/(?<=[.!?])\s+(?=[A-Z])/)){
        const previous=sentences.at(-1)?.trimEnd()||"";
        if(sentences.length && /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|Mt|No|vs|etc|Inc|Ltd|Co|a\.m|p\.m|[A-Z])\.$/i.test(previous))
          sentences[sentences.length-1]+=" "+piece;
        else sentences.push(piece);
      }
      for(const sentence of sentences){
        if(paragraph.length>410 || (paragraph.length>140 && /^(To take advantage|In any case|Even in outlandish|Number and probability|The philosopher|However,|For example,|In contrast,)/.test(sentence))){
          lines.push(paragraph);
          paragraph="";
        }
        paragraph+=(paragraph?" ":"")+sentence;
      }
      return [...lines,paragraph].join("\n\n");
    }).join("\n\n");
  }

  function tidyQuant(q) {
    if (q.id === "Actual-MH-CET-2016-q163") Object.assign(q,{
      prompt: "Express 10 + 1/3 as a single fraction in lowest terms.",
      explanation: "Write 10 as 30/3. Adding 1/3 gives 31/3.",
      file: "Original practice question", keyType: "Original worked solution", keySource: "Mock Lab"
    });
    if (/^(ec3912|bf7979|971bd3|054997|a49926|4c1070|b8dd48|6c6397|4153cb)/.test(q.id))
      q.prompt=q.prompt.slice(0,q.prompt.indexOf("?")+1);
    q.prompt=q.prompt.replace(/[ \t]+/g," ").replace(/^DIRECTIONS? for the question[.:] Solve the following question and mark the best possible option\.\s*/i,"")
      .replace(/([^\n])\n(?=[a-z])/g,"$1 ").replace(/ +([?,])/g,"$1");
    const fractions=Object.values(q.choiceTexts||{}).every(v=>/^\d+\n\d+$/.test(v));
    for(const [letter,value] of Object.entries(q.choiceTexts||{})){
      if(typeof value!=="string") continue;
      q.choiceTexts[letter]=fractions?value.replace("\n","/"):value.replace(/\nFor question 138[\s\S]*$/,"")
        .replace(/([^\n])\n(?=[a-z])/g,"$1 ");
    }
  }

  function reasoningText(value) {
    return value.replace(/^DIRECTIONS? for the question[.:] Solve the following question and mark the best possible option\.\s*/i, "")
      .replace(/^(I{1,3}|IV|\d{1,2}|[A-E])\.\n(?=\S)/gm, "$1. ")
      .replace(/\n[ \t]*([,.?])/g,"$1")
      .replace(/([a-z,])\n(?=[a-z])/g,"$1 ")
      .replace(/[ \t]+,/g,",").replace(/([a-z]) +\?/gi,"$1?")
      .replace(/[ \t]{2,}/g," ");
  }

  function prepare(q) {
    if (q.explanation) q.explanation = explanation(q.explanation);
    if (q.id === "Actual-MH-CET-2017-q191") {
      q.explanation = "The two groups contain 91% (at most four) and 36% (at least three) of students. Their ratios give boys = 91×5/8 + 36×5/9 = 76.875 and girls = 91×3/8 + 36×4/9 = 50.125. So boys are about 53% more.";
    }
    for (const [key, value] of Object.entries(q.choiceTexts || {})) {
      if (typeof value === "string") {
        const text = normalize(value);
        q.choiceTexts[key] = q.s === "LR" ? reasoningText(text).replace(/\s+/g," ") : text;
      }
    }
    if (q.s !== "VA" || !q.prompt) {
      if (q.prompt) q.prompt = normalize(q.prompt);
      if (q.s === "LR" && q.prompt) q.prompt = reasoningText(q.prompt);
      if (q.contextText) {
        q.contextText = normalize(q.contextText);
        if (/^read .*?(passage|paragraph)/i.test(q.contextText)) q.contextText = readingLayout(q.contextText);
      }
      if (q.s === "QA" && q.prompt) tidyQuant(q);
      if (q.prompt && /^read .*?(passage|paragraph)/i.test(q.prompt)) q.prompt = readingLayout(q.prompt);
      if (q.s === "AR" && q.topic === "figure series" && /^Problem Figures\s+Answer Figures$/i.test(q.prompt))
        q.prompt = "Which figure comes next in the series?";
      return;
    }
    separateReading(q);
    if (q.contextText) {
      const same = q.contextText.trim() === q.prompt.trim();
      const split = q.contextText.match(/(?:source\s*:\s*https?:\/\/\S+\s+)(?=With which|Which of|According to|What does)|\n(?=In the author’s opinion, what set the Hippies)/i);
      if (split) {
        if (same) q.prompt = q.contextText.slice(split.index + split[0].length)
          .replace("statements. would", "statements would");
        q.contextText = q.contextText.slice(0, split.index);
      } else if (same) {
        q.contextText = "";
      }
      if (q.contextText) q.contextText = readingLayout(passage(normalize(q.contextText)));
    }
    q.prompt = readingLayout(clean(normalize(q.prompt)))
      .replace("statements. would the author disagree", "statements would the author disagree")
      .replace("The book is full of updated and contemparary commentary.", "The book is <b>full</b> of <b>updated</b> and <b>contemparary</b> <b>commentary</b>.")
      .replace(/([^.!?:\n])\n(?=[a-z])/g, "$1 ");
    if (/No exchange required/i.test(q.prompt)) {
      q.prompt = q.prompt.replace(/\s+/g, " ").replace(/^(?:Direction: )?.*?No exchange required['’]\.\s*/is,
        "Exchange the highlighted words to correct the sentence. If it is already correct, choose ‘No exchange required’.\n\n")
        .replace(/([\w’-]+) (\([A-E1-5]\))/g, "<b>$1 $2</b>");
    }
    if (q.prompt.startsWith("In this question, four words are given in bold.") && q.prompt.includes("<b>")) {
      q.prompt = q.prompt.replace(/^.*?as your answer\.\s*/s,
        "Choose the bold word that is misspelled or used incorrectly. If none is wrong, choose ‘All correct’.\n\n");
    }
    for (const [letter, value] of Object.entries(q.choiceTexts || {})) {
      if (typeof value === "string") q.choiceTexts[letter] = prose(clean(value))
        .replace(/^(full)\n3\n\+\n45[^]*349$/, "$1")
        .replace(/^(Terminate)(?:\n[\d.]+%)+$/, "$1")
        .replace(/([a-z])\n(?=[a-z])/g, "$1 ");
    }
  }
  return {prepare, html};
})();
