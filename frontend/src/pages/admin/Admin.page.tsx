import { useEffect, useState, type SubmitEvent } from 'react';
import { motion } from 'motion/react';
import { useDispatch } from 'react-redux';
import {
  Alert,
  Badge,
  Button,
  Card,
  Container,
  Group,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useChaos } from '~/components/Chaos/ChaosContext';
import { useActions, useAppSelector } from '~/hooks';
import { questionsSlice, type Dispatch } from '~/redux';

export function AdminPage() {
  const dispatch = useDispatch<Dispatch>();
  const { clearError, deleteQuestion, getQuestions } = useActions(questionsSlice.actions);
  const { errorMessage, isLoading, questions } = useAppSelector((state) => state.questions);
  const { fireConfetti, playSynth } = useChaos();
  const [category, setCategory] = useState('');
  const [questionText, setQuestionText] = useState('');
  // TODO uncomment me out lol
  const isAdmin = true; //account.role === AccountRole.Admin;

  useEffect(() => {
    if (isAdmin) {
      getQuestions();
    }
  }, [getQuestions, isAdmin]);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();

    const result = await dispatch(
      questionsSlice.actions.createQuestion({
        category: category.trim(),
        question: questionText.trim(),
      })
    );

    if (questionsSlice.actions.createQuestion.fulfilled.match(result)) {
      playSynth('coin');
      fireConfetti('rainbow');
      setCategory('');
      setQuestionText('');
    }
  }

  if (!isAdmin) {
    return (
      <Container component="main" size="md" py="xl">
        <Alert color="red" variant="filled" title="Admin access required">
          Only administrators can view and manage questions.
        </Alert>
      </Container>
    );
  }

  const questionsByCategory = questions.reduce<Record<string, typeof questions>>(
    (groups, question) => {
      (groups[question.category] ??= []).push(question);
      return groups;
    },
    {}
  );

  return (
    <Container component="main" size="md" py="xl">
      <Stack gap="xl">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <Title order={1} className="fd-hero-title" fz={{ base: 30, sm: 40 }}>
              Question management
            </Title>
            <Text fw={700} c="#b8ff00" style={{ fontFamily: '"Silkscreen", monospace' }}>
              ⚡ GOD_MODE_CONSOLE.EXE ⚡
            </Text>
          </div>
          <Badge color="pink" size="xl" variant="filled">
            {questions.length} QUESTIONS
          </Badge>
        </div>

        {errorMessage && (
          <Alert color="red" variant="filled" title="Unable to manage questions">
            {errorMessage}
          </Alert>
        )}

        <Card className="fd-card fd-card-flyer" padding="lg">
          <form onSubmit={(event) => void handleSubmit(event)}>
            <Stack gap="md">
              <Title order={2} c="#ffe600">
                ➕ Add a question
              </Title>
              <TextInput
                label="Category"
                value={category}
                onChange={(event) => setCategory(event.currentTarget.value)}
                required
              />
              <Textarea
                label="Question"
                value={questionText}
                onChange={(event) => setQuestionText(event.currentTarget.value)}
                minRows={3}
                autosize
                required
              />
              <Group justify="flex-end">
                <Button type="submit" loading={isLoading} className="fd-gel-btn-lime">
                  ⚡ Add question
                </Button>
              </Group>
            </Stack>
          </form>
        </Card>

        <Stack gap="lg">
          <Title order={2} c="#00f5ff">
            📜 Questions
          </Title>
          {isLoading && questions.length === 0 && (
            <Text c="#ffe600" fw={700}>
              Loading questions...
            </Text>
          )}
          {!isLoading && !errorMessage && questions.length === 0 && (
            <Text c="#ffe600" fw={700}>
              No questions have been added yet.
            </Text>
          )}

          {Object.entries(questionsByCategory)
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([groupCategory, categoryQuestions]) => (
              <Stack key={groupCategory} gap="sm">
                <Badge color="cyan" c="#000" size="lg" variant="filled">
                  ★ {groupCategory}
                </Badge>
                {categoryQuestions.map((question) => (
                  <motion.div key={question.id} whileHover={{ scale: 1.01 }}>
                    <Card className="fd-card" padding="md">
                      <Group justify="space-between" align="flex-start">
                        <Text style={{ flex: 1 }} fw={700} c="#fff">
                          {question.question}
                        </Text>
                        <Button
                          color="red"
                          variant="filled"
                          size="xs"
                          disabled={isLoading}
                          onClick={() => deleteQuestion(question.id)}
                        >
                          Delete
                        </Button>
                      </Group>
                    </Card>
                  </motion.div>
                ))}
              </Stack>
            ))}
        </Stack>
      </Stack>
    </Container>
  );
}
