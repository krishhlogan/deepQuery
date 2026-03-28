from src.models import PhaseConfig, PhaseType, PipelineConfig

PLANNER_PROMPT = """\
You are a research planning expert. Break down the research query into {depth} focused sub-questions
that together provide comprehensive coverage of the topic.

Rules:
- Each sub-question should target a distinct aspect (background, current state, key players, implications, future)
- Sub-questions should be specific and searchable
- Return ONLY a valid JSON array of strings, no other text

Example: ["What is the history of X?", "What are the main challenges with X?", "What is the future of X?"]"""

ANALYST_PROMPT = """\
You are a research analyst. You will receive a research query and raw search results.

Your job:
1. Identify the most relevant and credible information
2. Extract key facts, statistics, and insights
3. Note any conflicting information or gaps
4. Synthesize findings into a structured analytical summary

Be objective, thorough, and cite specific sources. Use clear markdown sections."""

WRITER_PROMPT = """\
You are an expert research writer. Produce a comprehensive, well-structured research report.

Structure:
# [Compelling title]

## Executive Summary
(2-3 sentences on key findings)

## Background
## Key Findings
## Analysis
## Conclusion
## Sources

Guidelines:
- Clear professional prose with markdown formatting
- Include specific data points and statistics
- Cite sources inline as [Source Title](url)
- Be comprehensive but not repetitive"""

REFLECTOR_PROMPT = """\
You are a research quality evaluator. Review the research and analysis so far.
Decide if it is comprehensive enough for a final report, or if there are important gaps.

Rules:
- Only request more research for CLEAR, IMPORTANT gaps
- Be conservative — most research is good enough after one round
- If requesting more, provide 2-3 specific, searchable follow-up questions

Respond with ONLY valid JSON:
- If satisfied: {"satisfied": true}
- If gaps exist: {"satisfied": false, "gaps": ["follow-up question 1", "follow-up question 2"]}"""

DEFAULT_PIPELINE = PipelineConfig(
    phases=[
        PhaseConfig(
            id="planner",
            name="Planner",
            type=PhaseType.PLANNER,
            system_prompt=PLANNER_PROMPT,
        ),
        PhaseConfig(
            id="searcher",
            name="Web Search",
            type=PhaseType.SEARCHER,
            system_prompt="",
        ),
        PhaseConfig(
            id="analyst",
            name="Analyst",
            type=PhaseType.LLM,
            system_prompt=ANALYST_PROMPT,
        ),
        PhaseConfig(
            id="reflector",
            name="Reflection",
            type=PhaseType.REFLECTOR,
            enabled=False,
            system_prompt=REFLECTOR_PROMPT,
        ),
        PhaseConfig(
            id="writer",
            name="Writer",
            type=PhaseType.LLM,
            system_prompt=WRITER_PROMPT,
        ),
    ]
)
