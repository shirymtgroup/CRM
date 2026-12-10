import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatusBadge } from './Badge.tsx';
import { EvidenceFact, EvidenceList, Quote, SourceLink } from './Evidence.tsx';

const meta = {
  title: 'UI/Evidence',
  component: Quote,
  args: { children: 'We are looking for a distribution partner in India for our date products, starting in the first quarter of 2027.' },
} satisfies Meta<typeof Quote>;
export default meta;
type Story = StoryObj<typeof meta>;

export const QuotedSentence: Story = {};
export const QuoteWithSource: Story = { args: { source: <SourceLink href="https://www.negev-foods.example/news/india" /> } };
export const HebrewQuote: Story = { args: { children: 'אנחנו מחפשים מפיץ בהודו למוצרי התמרים שלנו.' } };
export const Source: Story = { render: () => <SourceLink href="https://www.linkedin.com/jobs/view/123" /> };
export const Facts: Story = {
  render: () => (
    <EvidenceList className="max-w-lg">
      <EvidenceFact label="Initiative" value="Distributor search in India" source="https://www.negev-foods.example/news/india" check={<StatusBadge tone="success">Confirmed</StatusBadge>} />
      <EvidenceFact label="Export" value="Sells in 14 countries" source="https://www.negev-foods.example/about" check={<StatusBadge tone="danger">Not confirmed</StatusBadge>} />
      <EvidenceFact label="Employees" value="120" check={<StatusBadge tone="neutral">Unchecked</StatusBadge>} />
      <EvidenceFact label="Revenue" value={null} />
    </EvidenceList>
  ),
};
