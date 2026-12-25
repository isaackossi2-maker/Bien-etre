import { useTranslation } from "react-i18next";
import Messenger from "../../components/Messenger";

export default function UserMessages() {
  const { t } = useTranslation();
  return (
    <div>
      <Messenger emptyContactsLabel={t("userMessages.emptyContacts")} />
    </div>
  );
}
